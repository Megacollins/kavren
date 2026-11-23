// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {KavrenTournaments} from "../src/KavrenTournaments.sol";

interface Vm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert() external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
}

contract KavrenTournamentsTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    KavrenTournaments k;
    address admin = address(0xA11CE);
    address org = address(0x0123);
    bytes32 seed = keccak256("bracket seed");
    uint256[] keys;
    address[] players;

    function setUp() public {
        vm.warp(1_800_000_000);
        k = new KavrenTournaments(admin, org);
        for (uint256 i = 1; i <= 5; i++) {
            keys.push(0xBEEF + i);
            players.push(vm.addr(0xBEEF + i));
        }
    }

    function _create(uint32 max) internal returns (uint256 id) {
        vm.prank(org);
        id = k.createTournament("chess", "Season One", max, uint64(block.timestamp + 1 days), keccak256("rules"), keccak256(abi.encodePacked(seed)));
    }

    function _sig(uint256 key, uint256 id, address player, bytes32 kid, uint256 deadline) internal returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", k.domainSeparator(), keccak256(abi.encode(k.REGISTER_TYPEHASH(), id, player, kid, deadline))));
        (v, r, s) = vm.sign(key, digest);
    }

    function assertEq(uint256 a, uint256 b) internal pure {
        require(a == b, "not equal");
    }

    function test_onlyOrganizerCreates() public {
        vm.expectRevert(KavrenTournaments.NotOrganizer.selector);
        k.createTournament("chess", "x", 4, uint64(block.timestamp + 1), bytes32(0), bytes32(uint256(1)));
    }

    function test_adminManagesOrganizers() public {
        vm.expectRevert(KavrenTournaments.NotAdmin.selector);
        k.setOrganizer(address(this), true);
        vm.prank(admin);
        k.setOrganizer(address(this), true);
        require(k.organizers(address(this)));
    }

    function test_selfAndRelayedRegistration() public {
        uint256 id = _create(4);
        vm.prank(players[0]);
        k.register(id, keccak256("user-a"));
        (uint8 v, bytes32 r, bytes32 s) = _sig(keys[1], id, players[1], keccak256("user-b"), block.timestamp + 600);
        k.registerFor(id, players[1], keccak256("user-b"), block.timestamp + 600, v, r, s); // relayed by anyone
        assertEq(k.tournament(id).players, 2);
        (bool reg,,, bytes32 kid) = k.entries(id, players[1]);
        require(reg && kid == keccak256("user-b"));
        vm.prank(players[0]);
        vm.expectRevert(KavrenTournaments.AlreadyRegistered.selector);
        k.register(id, keccak256("again"));
    }

    function test_relayRejectsForgedTamperedOrExpiredSignatures() public {
        uint256 id = _create(4);
        (uint8 v, bytes32 r, bytes32 s) = _sig(keys[0], id, players[1], keccak256("x"), block.timestamp + 600); // signed by the wrong key
        vm.expectRevert(KavrenTournaments.BadSignature.selector);
        k.registerFor(id, players[1], keccak256("x"), block.timestamp + 600, v, r, s);
        (v, r, s) = _sig(keys[1], id, players[1], keccak256("x"), block.timestamp + 600);
        vm.expectRevert(KavrenTournaments.BadSignature.selector); // kavrenId tampered
        k.registerFor(id, players[1], keccak256("y"), block.timestamp + 600, v, r, s);
        vm.warp(block.timestamp + 601);
        vm.expectRevert(KavrenTournaments.Expired.selector);
        k.registerFor(id, players[1], keccak256("x"), block.timestamp - 1, v, r, s);
    }

    function test_capacityAndDeadline() public {
        uint256 id = _create(2);
        vm.prank(players[0]);
        k.register(id, 0);
        vm.prank(players[1]);
        k.register(id, 0);
        vm.prank(players[2]);
        vm.expectRevert(KavrenTournaments.Full.selector);
        k.register(id, 0);
        uint256 id2 = _create(8);
        vm.warp(block.timestamp + 2 days);
        vm.prank(players[0]);
        vm.expectRevert(KavrenTournaments.RegistrationClosed.selector);
        k.register(id2, 0);
    }

    function test_startNeedsTheCommittedSeed() public {
        uint256 id = _create(4);
        vm.prank(players[0]);
        k.register(id, 0);
        vm.prank(org);
        vm.expectRevert(KavrenTournaments.BadState.selector); // fewer than 2 players
        k.start(id, seed);
        vm.prank(players[1]);
        k.register(id, 0);
        vm.prank(org);
        vm.expectRevert(KavrenTournaments.BadInput.selector);
        k.start(id, keccak256("different"));
        vm.prank(org);
        k.start(id, seed);
        require(k.tournament(id).bracketSeed == seed);
        vm.prank(players[2]);
        vm.expectRevert(KavrenTournaments.BadState.selector);
        k.register(id, 0);
    }

    function test_fullBracketWithByeCrownsChampion() public {
        uint256 id = _create(8);
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(players[i]);
            k.register(id, 0);
        }
        vm.startPrank(org);
        k.start(id, seed);
        k.recordMatch(id, 1, 0, players[0], players[1], keccak256("m1")); // players[2] has a bye
        vm.expectRevert(KavrenTournaments.AlreadyEliminated.selector);
        k.recordMatch(id, 2, 0, players[1], players[2], keccak256("bad"));
        vm.expectRevert(KavrenTournaments.AlreadyRecorded.selector);
        k.recordMatch(id, 1, 0, players[2], players[0], keccak256("dup"));
        vm.expectRevert(KavrenTournaments.NotRegistered.selector);
        k.recordMatch(id, 2, 0, players[4], players[0], keccak256("x"));
        k.recordMatch(id, 2, 0, players[2], players[0], keccak256("final"));
        vm.stopPrank();
        KavrenTournaments.Tournament memory t = k.tournament(id);
        require(t.status == KavrenTournaments.Status.Finished && t.champion == players[2], "champion");
        vm.prank(org);
        vm.expectRevert(KavrenTournaments.BadState.selector);
        k.recordMatch(id, 3, 0, players[2], players[1], keccak256("late"));
    }

    function test_nothingIsPayable() public {
        (bool ok,) = address(k).call{value: 1}("");
        require(!ok, "accepted value");
    }
}
