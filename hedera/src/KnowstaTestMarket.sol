// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @notice A test market with real test HBAR collateral and non-transferable test credits.
contract KnowstaTestMarket {
    uint256 public constant UNIT = 1e18;
    uint256 public constant THRESHOLD_BPS = 8_000;
    uint256 public constant MAX_PRICE = 1_000e18;
    uint256 private immutable collateralScale;
    address public immutable priceOperator = msg.sender;
    uint256 public price = 1e18;

    struct Loan {
        uint256 collateral;
        uint256 debt;
        uint256 credits;
        address agent;
        uint256 remainingCap;
        uint256 expiresAt;
    }

    mapping(address => Loan) public loans;
    mapping(address => mapping(bytes32 => bool)) public usedJobs;

    error WrongNetwork();
    error InvalidInput();
    error PositionExists();
    error Unauthorized();
    error Expired();
    error CapExceeded();
    error JobAlreadyUsed();
    error PositionChanged();
    error TransferFailed();

    event PriceSet(uint256 price);
    event LoanOpened(address indexed borrower, uint256 collateral, uint256 debt);
    event BudgetSet(address indexed borrower, address indexed agent, uint256 cap, uint256 expiresAt);
    event Repaid(
        address indexed borrower,
        address indexed agent,
        bytes32 indexed job,
        uint256 amount,
        uint256 healthBefore,
        uint256 healthAfter
    );

    constructor() {
        if (block.chainid != 296 && block.chainid != 31337) revert WrongNetwork();
        // Hedera exposes native value in tinybars inside Solidity.
        collateralScale = block.chainid == 296 ? 1e10 : 1;
    }

    function setPrice(uint256 nextPrice) external {
        if (msg.sender != priceOperator) revert Unauthorized();
        if (nextPrice == 0 || nextPrice > MAX_PRICE) revert InvalidInput();
        price = nextPrice;
        emit PriceSet(nextPrice);
    }

    function open(uint256 debt) external payable {
        if (loans[msg.sender].collateral != 0) revert PositionExists();
        if (msg.value == 0 || debt == 0 || debt > _weightedValue(msg.value) / 2) revert InvalidInput();
        loans[msg.sender] = Loan(msg.value, debt, debt, address(0), 0, 0);
        emit LoanOpened(msg.sender, msg.value, debt);
    }

    function setBudget(address agent, uint256 cap, uint256 expiresAt) external {
        Loan storage loan = loans[msg.sender];
        if (loan.debt == 0) revert InvalidInput();
        if (cap != 0 && (agent == address(0) || expiresAt <= block.timestamp || cap > loan.credits)) {
            revert InvalidInput();
        }
        loan.agent = agent;
        loan.remainingCap = cap;
        loan.expiresAt = expiresAt;
        emit BudgetSet(msg.sender, agent, cap, expiresAt);
    }

    function snapshot(address borrower) external view returns (uint256, uint256, uint256, uint256, uint256, uint256) {
        Loan storage loan = loans[borrower];
        return (loan.debt, _weightedValue(loan.collateral), _health(loan), loan.remainingCap, loan.expiresAt, price);
    }

    function agentRepay(address borrower, uint256 amount, bytes32 job, uint256 expectedDebt, uint256 expectedPrice)
        external
    {
        Loan storage loan = loans[borrower];
        if (msg.sender != loan.agent) revert Unauthorized();
        if (block.timestamp >= loan.expiresAt) revert Expired();
        if (job == bytes32(0) || amount == 0 || amount >= loan.debt) revert InvalidInput();
        if (usedJobs[borrower][job]) revert JobAlreadyUsed();
        if (amount > loan.remainingCap) revert CapExceeded();
        if (loan.debt != expectedDebt || price != expectedPrice) revert PositionChanged();

        uint256 beforeHealth = _health(loan);
        usedJobs[borrower][job] = true;
        loan.remainingCap -= amount;
        loan.debt -= amount;
        loan.credits -= amount;
        emit Repaid(borrower, msg.sender, job, amount, beforeHealth, _health(loan));
    }

    function close() external {
        Loan memory loan = loans[msg.sender];
        if (loan.collateral == 0) revert InvalidInput();
        delete loans[msg.sender];
        // All remaining credits are held in the position and burned when it closes.
        (bool ok,) = msg.sender.call{value: loan.collateral}("");
        if (!ok) revert TransferFailed();
    }

    function _weightedValue(uint256 collateral) private view returns (uint256) {
        return collateral * collateralScale * price / UNIT * THRESHOLD_BPS / 10_000;
    }

    function _health(Loan storage loan) private view returns (uint256) {
        return loan.debt == 0 ? type(uint256).max : _weightedValue(loan.collateral) * UNIT / loan.debt;
    }
}
