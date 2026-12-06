// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
contract TestTreasury { uint256 public totalReceived; receive() external payable { totalReceived += msg.value; } }
