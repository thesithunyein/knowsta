// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {KnowstaTestMarket} from "../src/KnowstaTestMarket.sol";

interface Vm {
    function deal(address account, uint256 balance) external;
    function prank(address sender) external;
    function expectRevert(bytes4 selector) external;
    function warp(uint256 timestamp) external;
    function chainId(uint256 chainId) external;
}

contract KnowstaTestMarketTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant BORROWER = address(0x101);
    address internal constant AGENT = address(0x102);
    address internal constant OTHER = address(0x103);
    bytes32 internal constant JOB = keccak256("repayment-1");
    KnowstaTestMarket internal market;

    function setUp() public {
        market = new KnowstaTestMarket();
        vm.deal(BORROWER, 1 ether);
        vm.prank(BORROWER);
        market.open{value: 1 ether}(0.4 ether);
        vm.prank(BORROWER);
        market.setBudget(AGENT, 0.06 ether, block.timestamp + 1 hours);
        market.setPrice(0.55 ether);
    }

    function testApprovedRepaymentImprovesHealthAndConsumesCap() public {
        vm.prank(AGENT);
        market.agentRepay(BORROWER, 0.04 ether, JOB, 0.4 ether, 0.55 ether);
        (uint256 debt,, uint256 health, uint256 cap,,) = market.snapshot(BORROWER);
        require(debt == 0.36 ether && cap == 0.02 ether);
        require(health > 1.2 ether);
        vm.expectRevert(KnowstaTestMarket.JobAlreadyUsed.selector);
        vm.prank(AGENT);
        market.agentRepay(BORROWER, 0.01 ether, JOB, debt, 0.55 ether);
    }

    function testOverCapDoesNotTouchState() public {
        vm.expectRevert(KnowstaTestMarket.CapExceeded.selector);
        vm.prank(AGENT);
        market.agentRepay(BORROWER, 0.07 ether, JOB, 0.4 ether, 0.55 ether);
        (uint256 debt,, uint256 health, uint256 cap,,) = market.snapshot(BORROWER);
        require(debt == 0.4 ether && health == 1.1 ether && cap == 0.06 ether);
        require(!market.usedJobs(BORROWER, JOB));
    }

    function testWrongAgentCannotRepay() public {
        vm.expectRevert(KnowstaTestMarket.Unauthorized.selector);
        vm.prank(OTHER);
        market.agentRepay(BORROWER, 0.04 ether, JOB, 0.4 ether, 0.55 ether);
    }

    function testExpiredBudgetCannotRepay() public {
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(KnowstaTestMarket.Expired.selector);
        vm.prank(AGENT);
        market.agentRepay(BORROWER, 0.04 ether, JOB, 0.4 ether, 0.55 ether);
    }

    function testPriceChangeInvalidatesDecision() public {
        market.setPrice(0.51 ether);
        vm.expectRevert(KnowstaTestMarket.PositionChanged.selector);
        vm.prank(AGENT);
        market.agentRepay(BORROWER, 0.04 ether, JOB, 0.4 ether, 0.55 ether);
    }

    function testHederaTinybarsAreNormalizedForHealth() public {
        vm.chainId(296);
        KnowstaTestMarket testnetMarket = new KnowstaTestMarket();
        vm.deal(BORROWER, 100_000_000);
        vm.prank(BORROWER);
        testnetMarket.open{value: 100_000_000}(0.4 ether);
        testnetMarket.setPrice(0.55 ether);
        (uint256 debt, uint256 weighted, uint256 health,,,) = testnetMarket.snapshot(BORROWER);
        require(debt == 0.4 ether && weighted == 0.44 ether && health == 1.1 ether);
    }
}
