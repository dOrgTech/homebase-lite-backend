const { ethers, JsonRpcProvider } = require('ethers');

const tokenAbiForErc20 = [
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "spender",
                "type": "address"
            },
            {
                "internalType": "uint256",
                "name": "value",
                "type": "uint256"
            }
        ],
        "name": "approve",
        "outputs": [
            {
                "internalType": "bool",
                "name": "",
                "type": "bool"
            }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [
            {
                "internalType": "uint256",
                "name": "initialSupply",
                "type": "uint256"
            }
        ],
        "stateMutability": "nonpayable",
        "type": "constructor"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "spender",
                "type": "address"
            },
            {
                "internalType": "uint256",
                "name": "allowance",
                "type": "uint256"
            },
            {
                "internalType": "uint256",
                "name": "needed",
                "type": "uint256"
            }
        ],
        "name": "ERC20InsufficientAllowance",
        "type": "error"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "sender",
                "type": "address"
            },
            {
                "internalType": "uint256",
                "name": "balance",
                "type": "uint256"
            },
            {
                "internalType": "uint256",
                "name": "needed",
                "type": "uint256"
            }
        ],
        "name": "ERC20InsufficientBalance",
        "type": "error"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "approver",
                "type": "address"
            }
        ],
        "name": "ERC20InvalidApprover",
        "type": "error"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "receiver",
                "type": "address"
            }
        ],
        "name": "ERC20InvalidReceiver",
        "type": "error"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "sender",
                "type": "address"
            }
        ],
        "name": "ERC20InvalidSender",
        "type": "error"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "spender",
                "type": "address"
            }
        ],
        "name": "ERC20InvalidSpender",
        "type": "error"
    },
    {
        "anonymous": false,
        "inputs": [
            {
                "indexed": true,
                "internalType": "address",
                "name": "owner",
                "type": "address"
            },
            {
                "indexed": true,
                "internalType": "address",
                "name": "spender",
                "type": "address"
            },
            {
                "indexed": false,
                "internalType": "uint256",
                "name": "value",
                "type": "uint256"
            }
        ],
        "name": "Approval",
        "type": "event"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "to",
                "type": "address"
            },
            {
                "internalType": "uint256",
                "name": "value",
                "type": "uint256"
            }
        ],
        "name": "transfer",
        "outputs": [
            {
                "internalType": "bool",
                "name": "",
                "type": "bool"
            }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "anonymous": false,
        "inputs": [
            {
                "indexed": true,
                "internalType": "address",
                "name": "from",
                "type": "address"
            },
            {
                "indexed": true,
                "internalType": "address",
                "name": "to",
                "type": "address"
            },
            {
                "indexed": false,
                "internalType": "uint256",
                "name": "value",
                "type": "uint256"
            }
        ],
        "name": "Transfer",
        "type": "event"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "from",
                "type": "address"
            },
            {
                "internalType": "address",
                "name": "to",
                "type": "address"
            },
            {
                "internalType": "uint256",
                "name": "value",
                "type": "uint256"
            }
        ],
        "name": "transferFrom",
        "outputs": [
            {
                "internalType": "bool",
                "name": "",
                "type": "bool"
            }
        ],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "owner",
                "type": "address"
            },
            {
                "internalType": "address",
                "name": "spender",
                "type": "address"
            }
        ],
        "name": "allowance",
        "outputs": [
            {
                "internalType": "uint256",
                "name": "",
                "type": "uint256"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [
            {
                "internalType": "address",
                "name": "account",
                "type": "address"
            }
        ],
        "name": "balanceOf",
        "outputs": [
            {
                "internalType": "uint256",
                "name": "",
                "type": "uint256"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "decimals",
        "outputs": [
            {
                "internalType": "uint8",
                "name": "",
                "type": "uint8"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "name",
        "outputs": [
            {
                "internalType": "string",
                "name": "",
                "type": "string"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "symbol",
        "outputs": [
            {
                "internalType": "string",
                "name": "",
                "type": "string"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "totalSupply",
        "outputs": [
            {
                "internalType": "uint256",
                "name": "",
                "type": "uint256"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    }
]

const ETH_NETWORKS = {
    etherlink_mainnet: {
        rpc: "https://node.mainnet.etherlink.com",
        rest: "https://explorer.etherlink.com/api/v2",
        chainId: 42793,
    },
    etherlink_shadownet: {
        rpc: "https://node.shadownet.etherlink.com",
        rest: "https://shadownet.explorer.etherlink.com/api/v2",
        chainId: 127823,
    },
    etherlink_testnet: {
        rpc: "https://node.ghostnet.etherlink.com",
        rest: "https://testnet.explorer.etherlink.com/api/v2",
    },
};

// Network names arrive from signed payloads and stored records; only the
// known ones may select an endpoint.
function assertEthNetwork(network) {
    if (typeof network !== "string" || !Object.prototype.hasOwnProperty.call(ETH_NETWORKS, network)) {
        throw new Error("Network is not supported");
    }
    return network;
}

function _getEthProvider(network) {
    return new JsonRpcProvider(ETH_NETWORKS[assertEthNetwork(network)].rpc);
}

function _getEthRestEndpoint(network) {
    return ETH_NETWORKS[assertEthNetwork(network)].rest;
}

/**
 * Voting token of an on-chain Homebase DAO on Etherlink, read from the DAO
 * contract itself. Returns the lowercased address or null when the contract
 * does not expose one.
 */
async function getEthDaoToken(network, daoAddress) {
    try {
        if (!ethers.isAddress(daoAddress)) return null;
        const provider = _getEthProvider(network);
        const dao = new ethers.Contract(daoAddress, ["function token() view returns (address)"], provider);
        const token = await dao.token();
        return ethers.isAddress(token) ? token.toLowerCase() : null;
    } catch (error) {
        console.error("[getEthDaoToken]", { network, daoAddress, error: error?.message });
        return null;
    }
}

/**
 * Number of addresses holding a token, from the block explorer. The public explorers answer programs
 * with a bot check whenever they choose to (mainnet does), so with BLOCKSCOUT_API_KEY set the
 * explorer's keyed API is used instead. Throws when the count is not available.
 */
async function getEthTokenHoldersCount(network, tokenAddress) {
    const { chainId } = ETH_NETWORKS[assertEthNetwork(network)];
    if (!ethers.isAddress(tokenAddress)) throw new Error("Invalid token address");
    const apiKey = chainId && process.env.BLOCKSCOUT_API_KEY;
    const url = apiKey ? `https://api.blockscout.com/${chainId}/api/v2` : _getEthRestEndpoint(network);
    const response = await fetch(`${url}/tokens/${tokenAddress}`, {
        headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`The explorer answered ${response.status}`);
    const { holders_count: holders } = await response.json();
    if (!/^\d+$/.test(String(holders))) throw new Error("The explorer has no holder count for this token");
    return Number(holders);
}

// Verifies an EIP-191 personal_sign signature (what wagmi's signMessage
// produces) over the plain-text payload and checks that the recovered signer
// is the address the request claims to come from. Returns true only when both
// hold; never throws.
function verifyEthSignature(signature, payloadBytes, expectedAddress) {
    if (typeof signature !== 'string' || typeof payloadBytes !== 'string' || typeof expectedAddress !== 'string') {
        return false;
    }
    if (!ethers.isAddress(expectedAddress)) {
        return false;
    }
    try {
        const recovered = ethers.verifyMessage(payloadBytes, signature);
        return recovered.toLowerCase() === expectedAddress.toLowerCase();
    } catch (error) {
        console.error('[verifyEthSignature] could not recover signer:', error?.message);
        return false;
    }
}

// Kept under the historical (misspelled) name for existing imports.
const verityEthSignture = verifyEthSignature;

// ✅ Working
async function getEthTokenMetadata(network, tokenAddress) {
    const token = new ethers.Contract(tokenAddress, tokenAbiForErc20, _getEthProvider(network));
    const [name, symbol, decimals, totalSupply, holders] = await Promise.all([
        token.name(),
        token.symbol(),
        token.decimals(),
        token.totalSupply(),
        getEthTokenHoldersCount(network, tokenAddress).catch((error) => {
            console.error("[getEthTokenMetadata:holders]", { network, tokenAddress, error: error.message });
        }),
    ]);
    return { name, symbol, decimals: decimals.toString(), totalSupply: totalSupply.toString(), holders };
}

// ✅ Working
async function getEthCurrentBlock(network) {
    const provider = _getEthProvider(network);
    const block = await provider.getBlock('latest');
    return block;
}

async function getEthCurrentBlockNumber(network) {
    const provider = _getEthProvider(network);
    const block = await provider.getBlock('latest');
    return block.number;
}

// ✅ Working
async function getEthUserBalanceAtLevel(network, walletAddress, tokenAddress, block = 0) {
    if (!block) block = await getEthCurrentBlockNumber(network);
    const provider = _getEthProvider(network);
    console.log({ network, walletAddress, tokenAddress, block })
    const tokenContract = new ethers.Contract(tokenAddress, tokenAbiForErc20, provider);
    const balance = await tokenContract.balanceOf(walletAddress, { blockTag: Number(block) });
    return balance;
}

async function getEthTotalSupply(network, tokenAddress, block = 0) {
    if (!block) block = await getEthCurrentBlockNumber(network);
    const provider = _getEthProvider(network);
    const tokenContract = new ethers.Contract(tokenAddress, tokenAbiForErc20, provider);
    const totalSupply = await tokenContract.totalSupply({ blockTag: block });
    return totalSupply;
}

async function getEthBlockTimeDifference(network) {
    const url = _getEthRestEndpoint(network)
    const etherlinkData = await fetch(`${url}/blocks?type=block`).then(x => x.json())
    const firstTwoBlocks = [etherlinkData.items[0], etherlinkData.items[1]]
    const timeDifference = Math.ceil(
        (new Date(firstTwoBlocks[0].timestamp).getTime() - new Date(firstTwoBlocks[1].timestamp).getTime()) / 1000
    )
    return {
        timeBetweenBlocks: timeDifference
    }
}
// getEthTokenMetadata("etherlink_testnet", "0x336bfd0356f6babec084f9120901c0296db1967e").then(console.log)

// ✅ Working
// getEthTotalSupply("sepoplia","0x336bfd0356f6babec084f9120901c0296db1967e").then((x)=>console.log("Total Suplpy",x))


// ✅ Working
// getEthUserBalanceAtLevel("sepoplia","0xA0E9D286a88C544C8b474275de4d1b8D97C2a81a","0x336bfd0356f6babec084f9120901c0296db1967e").then(console.log)


// ✅ Working
// getEthCurrentBlockNumber("etherlink_testnet").then(console.log)

console.log("from ETH")

module.exports = {
    verityEthSignture,
    verifyEthSignature,
    assertEthNetwork,
    getEthDaoToken,
    getEthTokenMetadata,
    getEthCurrentBlock,
    getEthCurrentBlockNumber,
    getEthUserBalanceAtLevel,
    getEthTotalSupply,
    getEthTokenHoldersCount,
    getEthBlockTimeDifference,
}