// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {KavrenLeague} from "../src/KavrenLeague.sol";

interface Vm {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
}

/// Stands in for the TapeOut circuits contract: only ownerOf is used.
contract MockProcessor {
    mapping(uint256 => address) public ownerOf;

    function set(uint256 id, address owner) external {
        ownerOf[id] = owner;
    }
}

contract KavrenLeagueTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    KavrenLeague k;
    MockProcessor p;
    address admin = address(0xA11CE);
    address org = address(0x0123);
    uint256 aliceKey = 0xA1;
    uint256 bobKey = 0xB0;
    address alice;
    address bob;
    bytes32 seed = keccak256("league seed");

    function setUp() public {
        vm.warp(1_800_000_000);
        p = new MockProcessor();
        k = new KavrenLeague(address(p), admin, org);
        alice = vm.addr(aliceKey);
        bob = vm.addr(bobKey);
        p.set(1, admin); // house circuits
        p.set(2, admin);
        p.set(3, admin);
        p.set(12, alice); // community circuits
        p.set(13, bob);
    }

    function _create() internal returns (uint256 id) {
        vm.prank(org);
        id = k.createLeague("checkers", 1, uint64(block.timestamp + 1 days), keccak256("rules"), keccak256(abi.encodePacked(seed)));
    }

    function _sig(uint256 key, uint256 id, uint256 circuitId, uint256 deadline) internal returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", k.domainSeparator(), keccak256(abi.encode(k.ENTER_TYPEHASH(), id, circuitId, deadline))));
        (v, r, s) = vm.sign(key, digest);
    }

    function _house(uint256 id, uint256 n) internal {
        for (uint256 c = 1; c <= n; c++) {
            vm.prank(org);
            k.enterHouse(id, c);
        }
    }

    function _r(uint32 a, uint32 b, uint8 leg, uint8 outcome) internal pure returns (KavrenLeague.Result memory) {
        return KavrenLeague.Result(a, b, leg, outcome, keccak256(abi.encodePacked(a, b, leg)));
    }

    function assertEq(uint256 a, uint256 b) internal pure {
        require(a == b, "not equal");
    }

    function test_onlyOrganizerCreatesAndAdminManages() public {
        vm.expectRevert(KavrenLeague.NotOrganizer.selector);
        k.createLeague("chess", 1, uint64(block.timestamp + 1 days), bytes32(0), keccak256("x"));
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadInput.selector); // entries must close in the future
        k.createLeague("chess", 1, uint64(block.timestamp), bytes32(0), keccak256("x"));
        vm.expectRevert(KavrenLeague.NotAdmin.selector);
        k.setOrganizer(alice, true);
        vm.prank(admin);
        k.setOrganizer(alice, true);
        require(k.organizers(alice));
    }

    function test_houseEntriesMustBeOwnedByAdmin() public {
        uint256 id = _create();
        _house(id, 2);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.NotOwner.selector); // alice's circuit is not a house circuit
        k.enterHouse(id, 12);
        vm.prank(alice);
        vm.expectRevert(KavrenLeague.NotOrganizer.selector);
        k.enterHouse(id, 3);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.AlreadyEntered.selector);
        k.enterHouse(id, 1);
        assertEq(k.entrants(id).length, 2);
    }

    function test_ownersEnterDirectlyOrBySignature() public {
        uint256 id = _create();
        vm.prank(bob);
        vm.expectRevert(KavrenLeague.NotOwner.selector); // bob does not own #12
        k.enter(id, 12);
        vm.prank(alice);
        k.enter(id, 12);
        (uint8 v, bytes32 r, bytes32 s) = _sig(bobKey, id, 13, block.timestamp + 600);
        k.enterFor(id, 13, block.timestamp + 600, v, r, s); // relayed by anyone
        assertEq(k.entrants(id).length, 2);
        require(k.entered(id, 13));
    }

    function test_relayRejectsWrongSignerTamperingAndExpiry() public {
        uint256 id = _create();
        (uint8 v, bytes32 r, bytes32 s) = _sig(aliceKey, id, 13, block.timestamp + 600); // alice signs for bob's circuit
        vm.expectRevert(KavrenLeague.BadSignature.selector);
        k.enterFor(id, 13, block.timestamp + 600, v, r, s);
        (v, r, s) = _sig(bobKey, id, 13, block.timestamp + 600);
        vm.expectRevert(KavrenLeague.BadSignature.selector); // circuit id tampered
        k.enterFor(id, 12, block.timestamp + 600, v, r, s);
        vm.warp(block.timestamp + 601);
        vm.expectRevert(KavrenLeague.Expired.selector);
        k.enterFor(id, 13, block.timestamp - 1, v, r, s);
    }

    function test_entriesCloseAndStartNeedsCommittedSeedAndTwoEntrants() public {
        uint256 id = _create();
        _house(id, 1);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadState.selector); // one entrant
        k.start(id, seed);
        _house2(id);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadInput.selector);
        k.start(id, keccak256("other seed"));
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.EntriesClosed.selector);
        k.enterHouse(id, 3);
        vm.prank(org);
        k.start(id, seed);
        require(k.league(id).seed == seed && k.league(id).status == KavrenLeague.Status.Running);
    }

    function _house2(uint256 id) internal {
        vm.prank(org);
        k.enterHouse(id, 2);
    }

    function test_fullRoundRobinTalliesPointsAndCrownsTopScorer() public {
        uint256 id = _create();
        _house(id, 3);
        vm.prank(org);
        k.start(id, seed);
        KavrenLeague.Result[] memory rs = new KavrenLeague.Result[](5);
        rs[0] = _r(0, 1, 0, 1); // #1 beats #2
        rs[1] = _r(0, 1, 1, 0); // draw
        rs[2] = _r(0, 2, 0, 2); // #3 beats #1
        rs[3] = _r(0, 2, 1, 1); // #1 beats #3
        rs[4] = _r(1, 2, 0, 2); // #3 beats #2
        vm.prank(org);
        k.recordResults(id, rs);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.Incomplete.selector);
        k.finish(id, 0);
        KavrenLeague.Result[] memory last = new KavrenLeague.Result[](1);
        last[0] = _r(1, 2, 1, 0); // draw
        vm.prank(org);
        k.recordResults(id, last);
        uint32[] memory pts = k.points(id);
        assertEq(pts[0], 7); // 3 + 1 + 0 + 3
        assertEq(pts[1], 2); // 0 + 1 + 0 + 1
        assertEq(pts[2], 7); // 3 + 3 + 1 + 0
        vm.prank(org);
        vm.expectRevert(KavrenLeague.NotTopScorer.selector);
        k.finish(id, 1);
        vm.prank(org);
        k.finish(id, 2); // tied leaders are both acceptable
        assertEq(k.league(id).champion, 3);
        require(k.league(id).status == KavrenLeague.Status.Finished);
    }

    function test_resultsAreValidatedAndRecordedOnce() public {
        uint256 id = _create();
        _house(id, 2);
        KavrenLeague.Result[] memory rs = new KavrenLeague.Result[](1);
        rs[0] = _r(0, 1, 0, 1);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadState.selector); // not started
        k.recordResults(id, rs);
        vm.prank(org);
        k.start(id, seed);
        vm.prank(alice);
        vm.expectRevert(KavrenLeague.NotOrganizer.selector);
        k.recordResults(id, rs);
        vm.prank(org);
        k.recordResults(id, rs);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.AlreadyRecorded.selector);
        k.recordResults(id, rs);
        rs[0] = _r(1, 0, 0, 1); // a must be below b
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadInput.selector);
        k.recordResults(id, rs);
        rs[0] = _r(0, 2, 0, 1); // no entrant 2
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadInput.selector);
        k.recordResults(id, rs);
        rs[0] = _r(0, 1, 2, 1); // only legs 0 and 1
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadInput.selector);
        k.recordResults(id, rs);
    }

    function test_cancel() public {
        uint256 id = _create();
        vm.prank(org);
        k.cancel(id);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadState.selector);
        k.enterHouse(id, 1);
        vm.prank(org);
        vm.expectRevert(KavrenLeague.BadState.selector);
        k.cancel(id);
    }
}
