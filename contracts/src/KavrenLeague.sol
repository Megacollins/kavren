// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ICircuitOwner {
    function ownerOf(uint256 id) external view returns (address);
}

/// @title KavrenLeague
/// @notice Public record of the Kavren Circuit League on X Layer: weekly round-robin leagues in which
///         TapeOut circuits on the Kavren processor play each other. Entrants are circuits, not wallets.
/// @dev No money moves through this contract. Games are played off chain by the Kavren server, every
///      move chosen by the circuit's eval() on the processor; the organizer posts each result with the
///      hash of its full replay record (seed, circuit ids, moves), which anyone can replay with the open
///      engines. The pairing seed is committed at creation and revealed at start. The contract tallies
///      points itself (win 3, draw 1) and only accepts a champion with the most points once every
///      game of the double round robin is recorded.
contract KavrenLeague {
    enum Status { None, Open, Running, Finished, Cancelled }

    struct League {
        string game;
        uint32 season;
        uint64 entriesClose;
        bytes32 rulesHash;
        bytes32 seedCommit; // keccak256(seed)
        bytes32 seed; // revealed at start
        Status status;
        uint32 recorded; // results recorded so far
        uint256 champion; // circuit id, set at finish
    }

    /// @dev outcome: 0 draw, 1 entrant `a` won, 2 entrant `b` won. `leg` 0 or 1 (each pair plays twice).
    struct Result {
        uint32 a;
        uint32 b;
        uint8 leg;
        uint8 outcome;
        bytes32 replayHash;
    }

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant ENTER_TYPEHASH = keccak256("Enter(uint256 leagueId,uint256 circuitId,uint256 deadline)");
    uint256 private constant HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;
    uint32 public constant MAX_ENTRANTS = 16;

    /// @notice The TapeOut processor whose circuits may enter (the Kavren processor).
    ICircuitOwner public immutable processor;
    address public admin;
    mapping(address => bool) public organizers;
    uint256 public leagueCount;

    mapping(uint256 => League) private _l;
    mapping(uint256 => uint256[]) private _entrants; // circuit ids, in entry order
    mapping(uint256 => mapping(uint256 => bool)) public entered;
    mapping(uint256 => uint32[]) private _points;
    mapping(uint256 => mapping(bytes32 => bool)) public resultRecorded; // key: keccak256(a, b, leg)

    event AdminTransferred(address indexed from, address indexed to);
    event OrganizerSet(address indexed account, bool enabled);
    event LeagueCreated(uint256 indexed id, string game, uint32 season, uint64 entriesClose, bytes32 rulesHash, bytes32 seedCommit);
    event Entered(uint256 indexed id, uint256 indexed circuitId, address indexed owner, bool house);
    event Started(uint256 indexed id, bytes32 seed, uint32 entrants);
    event MatchRecorded(uint256 indexed id, uint256 indexed circuitA, uint256 indexed circuitB, uint8 leg, uint8 outcome, bytes32 replayHash);
    event Finished(uint256 indexed id, uint256 indexed championCircuit, uint32 points);
    event Cancelled(uint256 indexed id);

    error NotAdmin();
    error NotOrganizer();
    error NotOwner();
    error BadState();
    error EntriesClosed();
    error Full();
    error AlreadyEntered();
    error AlreadyRecorded();
    error Incomplete();
    error NotTopScorer();
    error BadSignature();
    error Expired();
    error BadInput();

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier onlyOrganizer() {
        if (!organizers[msg.sender]) revert NotOrganizer();
        _;
    }

    constructor(address processor_, address admin_, address organizer_) {
        if (processor_ == address(0) || admin_ == address(0)) revert BadInput();
        processor = ICircuitOwner(processor_);
        admin = admin_;
        emit AdminTransferred(address(0), admin_);
        if (organizer_ != address(0)) {
            organizers[organizer_] = true;
            emit OrganizerSet(organizer_, true);
        }
    }

    // ---------------- admin ----------------
    function transferAdmin(address to) external onlyAdmin {
        if (to == address(0)) revert BadInput();
        emit AdminTransferred(admin, to);
        admin = to;
    }

    function setOrganizer(address account, bool enabled) external onlyAdmin {
        organizers[account] = enabled;
        emit OrganizerSet(account, enabled);
    }

    // ---------------- lifecycle ----------------
    function createLeague(string calldata game, uint32 season, uint64 entriesClose, bytes32 rulesHash, bytes32 seedCommit)
        external
        onlyOrganizer
        returns (uint256 id)
    {
        if (bytes(game).length == 0 || entriesClose <= block.timestamp || seedCommit == bytes32(0)) revert BadInput();
        id = ++leagueCount;
        League storage l = _l[id];
        l.game = game;
        l.season = season;
        l.entriesClose = entriesClose;
        l.rulesHash = rulesHash;
        l.seedCommit = seedCommit;
        l.status = Status.Open;
        emit LeagueCreated(id, game, season, entriesClose, rulesHash, seedCommit);
    }

    /// @notice A circuit owner enters their circuit (they pay the gas).
    function enter(uint256 id, uint256 circuitId) external {
        if (processor.ownerOf(circuitId) != msg.sender) revert NotOwner();
        _enter(id, circuitId, msg.sender, false);
    }

    /// @notice Enter a circuit whose owner signed an EIP-712 message; anyone may relay it (the relayer pays gas).
    function enterFor(uint256 id, uint256 circuitId, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        if (block.timestamp > deadline) revert Expired();
        address owner = processor.ownerOf(circuitId);
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encode(ENTER_TYPEHASH, id, circuitId, deadline)))
        );
        if (uint256(s) > HALF_N || (v != 27 && v != 28)) revert BadSignature();
        address signer = ecrecover(digest, v, r, s);
        if (signer == address(0) || signer != owner) revert BadSignature();
        _enter(id, circuitId, owner, false);
    }

    /// @notice House circuits: circuits owned by the admin (Kavren's own) are entered by the organizer.
    function enterHouse(uint256 id, uint256 circuitId) external onlyOrganizer {
        address owner = processor.ownerOf(circuitId);
        if (owner != admin) revert NotOwner();
        _enter(id, circuitId, owner, true);
    }

    function _enter(uint256 id, uint256 circuitId, address owner, bool house) private {
        League storage l = _l[id];
        if (l.status != Status.Open) revert BadState();
        if (block.timestamp > l.entriesClose) revert EntriesClosed();
        if (entered[id][circuitId]) revert AlreadyEntered();
        if (_entrants[id].length >= MAX_ENTRANTS) revert Full();
        entered[id][circuitId] = true;
        _entrants[id].push(circuitId);
        _points[id].push(0);
        emit Entered(id, circuitId, owner, house);
    }

    /// @notice Reveal the pairing seed and start play. Needs at least two entrants.
    function start(uint256 id, bytes32 seed) external onlyOrganizer {
        League storage l = _l[id];
        if (l.status != Status.Open || _entrants[id].length < 2) revert BadState();
        if (keccak256(abi.encodePacked(seed)) != l.seedCommit) revert BadInput();
        l.seed = seed;
        l.status = Status.Running;
        emit Started(id, seed, uint32(_entrants[id].length));
    }

    /// @notice Record results of the double round robin. `a` and `b` are entrant indexes; each ordered
    ///         pair a<b plays leg 0 and leg 1 once.
    function recordResults(uint256 id, Result[] calldata results) external onlyOrganizer {
        League storage l = _l[id];
        if (l.status != Status.Running) revert BadState();
        uint256 n = _entrants[id].length;
        uint32[] storage pts = _points[id];
        for (uint256 i; i < results.length; i++) {
            Result calldata x = results[i];
            if (x.a >= x.b || x.b >= n || x.leg > 1 || x.outcome > 2) revert BadInput();
            bytes32 key = keccak256(abi.encodePacked(x.a, x.b, x.leg));
            if (resultRecorded[id][key]) revert AlreadyRecorded();
            resultRecorded[id][key] = true;
            if (x.outcome == 0) {
                pts[x.a] += 1;
                pts[x.b] += 1;
            } else if (x.outcome == 1) {
                pts[x.a] += 3;
            } else {
                pts[x.b] += 3;
            }
            l.recorded += 1;
            emit MatchRecorded(id, _entrants[id][x.a], _entrants[id][x.b], x.leg, x.outcome, x.replayHash);
        }
    }

    /// @notice Close the league. Every game must be recorded and the champion must have the most points
    ///         (ties are broken off chain by the published rules; any tied leader is accepted).
    function finish(uint256 id, uint32 championIndex) external onlyOrganizer {
        League storage l = _l[id];
        if (l.status != Status.Running) revert BadState();
        uint256 n = _entrants[id].length;
        if (l.recorded != n * (n - 1)) revert Incomplete();
        if (championIndex >= n) revert BadInput();
        uint32[] storage pts = _points[id];
        for (uint256 i; i < n; i++) if (pts[i] > pts[championIndex]) revert NotTopScorer();
        l.champion = _entrants[id][championIndex];
        l.status = Status.Finished;
        emit Finished(id, l.champion, pts[championIndex]);
    }

    function cancel(uint256 id) external onlyOrganizer {
        League storage l = _l[id];
        if (l.status != Status.Open && l.status != Status.Running) revert BadState();
        l.status = Status.Cancelled;
        emit Cancelled(id);
    }

    // ---------------- views ----------------
    function league(uint256 id) external view returns (League memory) {
        return _l[id];
    }

    function entrants(uint256 id) external view returns (uint256[] memory) {
        return _entrants[id];
    }

    function points(uint256 id) external view returns (uint32[] memory) {
        return _points[id];
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("KavrenLeague"), keccak256("1"), block.chainid, address(this)));
    }
}
