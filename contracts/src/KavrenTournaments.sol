// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title KavrenTournaments
/// @notice Public record of Kavren tournaments on X Layer: who entered, every result, and the champion.
/// @dev No money moves through this contract: no entry fees, no prizes, nothing payable.
///      Results are attested by an organizer (the Kavren game server). Each result carries the hash of
///      the full match record (moves + revealed seed) so anyone can replay the match with the open-source
///      engines and check the attested winner. The bracket order comes from a seed committed when the
///      tournament is created, before anyone registers, and revealed when it starts.
contract KavrenTournaments {
    enum Status { None, Open, Running, Finished, Cancelled }

    struct Tournament {
        string game;
        string name;
        uint32 maxPlayers;
        uint32 players;
        uint32 eliminated;
        uint64 registrationEnds;
        Status status;
        bytes32 rulesHash;
        bytes32 bracketCommit; // keccak256(bracketSeed)
        bytes32 bracketSeed; // revealed at start
        address champion;
    }

    struct Entry {
        bool registered;
        bool eliminated;
        uint32 wins;
        bytes32 kavrenId; // keccak256 of the player's Kavren user id (no personal data on chain)
    }

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant REGISTER_TYPEHASH =
        keccak256("Register(uint256 tournamentId,address player,bytes32 kavrenId,uint256 deadline)");
    uint256 private constant HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    address public admin;
    mapping(address => bool) public organizers;
    uint256 public count;
    mapping(uint256 => Tournament) private _t;
    mapping(uint256 => mapping(address => Entry)) public entries;
    mapping(uint256 => address[]) private _roster;
    mapping(uint256 => mapping(bytes32 => bool)) public matchRecorded; // key: keccak256(round, index)

    event AdminTransferred(address indexed from, address indexed to);
    event OrganizerSet(address indexed account, bool enabled);
    event TournamentCreated(uint256 indexed id, string game, string name, uint32 maxPlayers, uint64 registrationEnds, bytes32 rulesHash, bytes32 bracketCommit);
    event Registered(uint256 indexed id, address indexed player, bytes32 kavrenId);
    event Started(uint256 indexed id, bytes32 bracketSeed, uint32 players);
    event MatchRecorded(uint256 indexed id, uint32 indexed round, uint32 index, address winner, address loser, bytes32 recordHash);
    event Finished(uint256 indexed id, address indexed champion);
    event Cancelled(uint256 indexed id);

    error NotAdmin();
    error NotOrganizer();
    error BadState();
    error RegistrationClosed();
    error Full();
    error AlreadyRegistered();
    error NotRegistered();
    error AlreadyEliminated();
    error AlreadyRecorded();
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

    constructor(address admin_, address organizer_) {
        if (admin_ == address(0)) revert BadInput();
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
    function createTournament(
        string calldata game,
        string calldata name,
        uint32 maxPlayers,
        uint64 registrationEnds,
        bytes32 rulesHash,
        bytes32 bracketCommit
    ) external onlyOrganizer returns (uint256 id) {
        if (maxPlayers < 2 || maxPlayers > 256 || registrationEnds <= block.timestamp || bracketCommit == bytes32(0)) revert BadInput();
        if (bytes(game).length == 0 || bytes(game).length > 16 || bytes(name).length == 0 || bytes(name).length > 64) revert BadInput();
        id = ++count;
        Tournament storage t = _t[id];
        t.game = game;
        t.name = name;
        t.maxPlayers = maxPlayers;
        t.registrationEnds = registrationEnds;
        t.status = Status.Open;
        t.rulesHash = rulesHash;
        t.bracketCommit = bracketCommit;
        emit TournamentCreated(id, game, name, maxPlayers, registrationEnds, rulesHash, bracketCommit);
    }

    /// @notice Register yourself (you pay the gas).
    function register(uint256 id, bytes32 kavrenId) external {
        _register(id, msg.sender, kavrenId);
    }

    /// @notice Register a player who signed an EIP-712 message; anyone may relay it (the relayer pays gas).
    function registerFor(uint256 id, address player, bytes32 kavrenId, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        if (block.timestamp > deadline) revert Expired();
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encode(REGISTER_TYPEHASH, id, player, kavrenId, deadline)))
        );
        if (uint256(s) > HALF_N || (v != 27 && v != 28)) revert BadSignature();
        address signer = ecrecover(digest, v, r, s);
        if (signer == address(0) || signer != player) revert BadSignature();
        _register(id, player, kavrenId);
    }

    function _register(uint256 id, address player, bytes32 kavrenId) private {
        Tournament storage t = _t[id];
        if (t.status != Status.Open) revert BadState();
        if (block.timestamp > t.registrationEnds) revert RegistrationClosed();
        if (t.players >= t.maxPlayers) revert Full();
        Entry storage e = entries[id][player];
        if (e.registered) revert AlreadyRegistered();
        e.registered = true;
        e.kavrenId = kavrenId;
        t.players += 1;
        _roster[id].push(player);
        emit Registered(id, player, kavrenId);
    }

    /// @notice Close registration and reveal the bracket seed committed at creation.
    function start(uint256 id, bytes32 bracketSeed) external onlyOrganizer {
        Tournament storage t = _t[id];
        if (t.status != Status.Open || t.players < 2) revert BadState();
        if (keccak256(abi.encodePacked(bracketSeed)) != t.bracketCommit) revert BadInput();
        t.status = Status.Running;
        t.bracketSeed = bracketSeed;
        emit Started(id, bracketSeed, t.players);
    }

    /// @notice Record one single-elimination result. The last result crowns the champion.
    function recordMatch(uint256 id, uint32 round, uint32 index, address winner, address loser, bytes32 recordHash) external onlyOrganizer {
        Tournament storage t = _t[id];
        if (t.status != Status.Running) revert BadState();
        if (winner == loser) revert BadInput();
        Entry storage w = entries[id][winner];
        Entry storage l = entries[id][loser];
        if (!w.registered || !l.registered) revert NotRegistered();
        if (w.eliminated || l.eliminated) revert AlreadyEliminated();
        bytes32 key = keccak256(abi.encodePacked(round, index));
        if (matchRecorded[id][key]) revert AlreadyRecorded();
        matchRecorded[id][key] = true;
        l.eliminated = true;
        w.wins += 1;
        t.eliminated += 1;
        emit MatchRecorded(id, round, index, winner, loser, recordHash);
        if (t.eliminated == t.players - 1) {
            t.status = Status.Finished;
            t.champion = winner;
            emit Finished(id, winner);
        }
    }

    function cancel(uint256 id) external onlyOrganizer {
        Tournament storage t = _t[id];
        if (t.status != Status.Open && t.status != Status.Running) revert BadState();
        t.status = Status.Cancelled;
        emit Cancelled(id);
    }

    // ---------------- views ----------------
    function tournament(uint256 id) external view returns (Tournament memory) {
        return _t[id];
    }

    function roster(uint256 id) external view returns (address[] memory) {
        return _roster[id];
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("KavrenTournaments"), keccak256("1"), block.chainid, address(this)));
    }
}
