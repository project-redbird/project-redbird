
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts@5.4.0/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts@5.4.0/token/ERC20/extensions/ERC20Capped.sol";
import "@openzeppelin/contracts@5.4.0/token/ERC20/extensions/ERC20Permit.sol";

contract Rightful is ERC20, ERC20Capped, ERC20Permit {

    // SUPPLY LIMITS

    uint256 public constant MAX_SUPPLY = 150_000_000_000 ether;
    uint256 public constant RIGHTS_RESERVE = 100_000_000_000 ether;
    uint256 public constant CONVERSION_LIMIT = 50_000_000_000 ether;

    // ISSUANCE ACCOUNTING

    uint256 public totalRightsMinted;
    uint256 public totalConversionMinted;

    // MINTING AUTHORITIES

    address public administrator;
    address public rightsMinter;
    address public conversionMinter;

    bool public mintingLocked;

    // EVENTS

    event MintersConfigured(
        address rightsMinter,
        address conversionMinter
    );

    event MintingPermissionsLocked();

    event RightsMinted(
        address indexed recipient,
        uint256 amount
    );

    event ConversionMinted(
        address indexed recipient,
        uint256 amount
    );

    // CONSTRUCTOR

    constructor()
        ERC20("Rightful", "RTFL")
        ERC20Capped(MAX_SUPPLY)
        ERC20Permit("Rightful")
    {
        administrator = msg.sender;
    }

    // CONFIGURE MINTING AUTHORITIES

    function configureMinters(
        address _rightsMinter,
        address _conversionMinter
    ) external {

        require(
            msg.sender == administrator,
            "Not administrator"
        );

        require(!mintingLocked, "Permissions locked");

        require(
            _rightsMinter != address(0) &&
            _conversionMinter != address(0),
            "Invalid minter"
        );

        require(
            _rightsMinter != _conversionMinter,
            "Minters must be different"
        );

        rightsMinter = _rightsMinter;
        conversionMinter = _conversionMinter;

        emit MintersConfigured(
            _rightsMinter,
            _conversionMinter
        );
    }

    // PERMANENTLY LOCK MINTING AUTHORITIES

    function lockMintingPermissions() external {

        require(
            msg.sender == administrator,
            "Not administrator"
        );

        require(!mintingLocked, "Already locked");

        require(
            rightsMinter != address(0) &&
            conversionMinter != address(0),
            "Minters not configured"
        );

        mintingLocked = true;
        administrator = address(0);

        emit MintingPermissionsLocked();
    }

    // RIGHTS-BASED ISSUANCE

    function mintRights(
        address recipient,
        uint256 amount
    ) external {

        require(mintingLocked, "Permissions not locked");

        require(
            msg.sender == rightsMinter,
            "Not rights minter"
        );

        require(
            totalRightsMinted + amount <= RIGHTS_RESERVE,
            "Rights reserve exceeded"
        );

        totalRightsMinted += amount;

        _mint(recipient, amount);

        emit RightsMinted(recipient, amount);
    }

    // CONVERSION-BASED ISSUANCE

    function mintConversion(
        address recipient,
        uint256 amount
    ) external {

        require(mintingLocked, "Permissions not locked");

        require(
            msg.sender == conversionMinter,
            "Not conversion minter"
        );

        require(
            totalConversionMinted + amount <= CONVERSION_LIMIT,
            "Conversion limit exceeded"
        );

        totalConversionMinted += amount;

        _mint(recipient, amount);

        emit ConversionMinted(recipient, amount);
    }

    // PUBLIC SUPPLY INFORMATION

    function remainingRights()
        external view returns (uint256)
    {
        return RIGHTS_RESERVE - totalRightsMinted;
    }

    function remainingConversion()
        external view returns (uint256)
    {
        return CONVERSION_LIMIT - totalConversionMinted;
    }

    // OPENZEPPELIN INHERITANCE

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Capped) {

        super._update(from, to, value);
    }
}
