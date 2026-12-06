// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts@5.4.0/utils/ReentrancyGuard.sol";

interface IConversionToken {
    function mintConversion(address recipient, uint256 amount) external;
    function remainingConversion() external view returns (uint256);
    function CONVERSION_LIMIT() external view returns (uint256);
    function conversionMinter() external view returns (address);
    function mintingLocked() external view returns (bool);
}

/// @notice One-way native BDAG conversion into Rightful, at 1:1.
contract ConversionGateway is ReentrancyGuard {
    uint256 public constant CONVERSION_LIMIT = 50_000_000_000 ether;
    IConversionToken public immutable token;
    address public immutable activationAuthority;
    address payable public treasury;
    bool public activated;
    uint256 public totalConverted;

    event Activated(address indexed treasury);
    event Converted(address indexed wallet, uint256 amount);

    constructor(address tokenAddress, address authority) {
        require(tokenAddress.code.length != 0, "Invalid token");
        require(authority != address(0), "Invalid authority");
        token = IConversionToken(tokenAddress);
        require(token.CONVERSION_LIMIT() == CONVERSION_LIMIT, "Limit mismatch");
        activationAuthority = authority;
    }

    function activate(address payable treasuryAddress) external {
        require(msg.sender == activationAuthority, "Not activation authority");
        require(!activated, "Already activated");
        require(treasuryAddress.code.length != 0 &&
            treasuryAddress != address(this) &&
            treasuryAddress != address(token), "Invalid treasury");
        require(token.mintingLocked(), "Minting not locked");
        require(token.conversionMinter() == address(this), "Wrong conversion minter");
        treasury = treasuryAddress;
        activated = true;
        emit Activated(treasuryAddress);
    }

    function remainingConversion() public view returns (uint256) {
        uint256 localRemaining = CONVERSION_LIMIT - totalConverted;
        uint256 tokenRemaining = token.remainingConversion();
        return localRemaining < tokenRemaining ? localRemaining : tokenRemaining;
    }

    function convert() external payable nonReentrant {
        require(activated, "Conversion dormant");
        require(msg.value != 0, "Zero conversion");
        require(msg.value <= remainingConversion(), "Conversion limit exceeded");
        totalConverted += msg.value;
        (bool success, ) = treasury.call{value: msg.value}("");
        require(success, "Treasury payment failed");
        token.mintConversion(msg.sender, msg.value);
        emit Converted(msg.sender, msg.value);
    }
}
