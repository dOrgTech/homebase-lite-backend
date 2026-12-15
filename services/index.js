const axios = require("axios");
const { customAlphabet } = require("nanoid/non-secure");
const nanoid = customAlphabet('1234567890abcdef', 16)


const networkNameMap = {
  mainnet: "mainnet",
  shadownet: "shadownet",
  ghostnet: "ghostnet",
};

const rpcNodes = {
  mainnet: process.env.RPC_URL_MAINNET || "https://tcinfra.net/rpc/tezos/mainnet",
  shadownet: process.env.RPC_URL_SHADOWNET || "https://rpc.shadownet.teztnets.com",
};

// Tried in order after the node above when it is down or its head has stopped moving.
const rpcFallbacks = {
  mainnet: ["https://rpc.tzkt.io/mainnet", "https://rpc.tzbeta.net", "https://mainnet.smartpy.io"],
  shadownet: ["https://rpc.tzkt.io/shadownet"],
};

// A node can keep answering while its head stops moving, so a head older than this counts as down.
const MAX_HEAD_AGE_MS = 5 * 60 * 1000;
const RPC_RECHECK_MS = 60 * 1000;
const healthyRpc = {};

const headAge = async (url) => {
  const { data } = await axios.get(`${url}/chains/main/blocks/head/header`, { timeout: 5000 });
  return Date.now() - new Date(data.timestamp).getTime();
};

// The first node in the list whose head is current, remembered for a minute.
const getRpcUrl = async (network) => {
  const urls = [rpcNodes[network], ...(rpcFallbacks[network] || []).filter((url) => url !== rpcNodes[network])];
  const cached = healthyRpc[network];
  if (cached && Date.now() - cached.checkedAt < RPC_RECHECK_MS) return cached.url;

  const ages = await Promise.all(urls.map((url) => headAge(url).catch(() => Infinity)));
  let index = ages.findIndex((age) => age < MAX_HEAD_AGE_MS);
  if (index === -1) index = Number.isFinite(Math.min(...ages)) ? ages.indexOf(Math.min(...ages)) : 0;
  healthyRpc[network] = { url: urls[index], checkedAt: Date.now() };
  return urls[index];
};

// Only these Tezos networks may be used to build RPC or TzKT URLs. Network
// names reach the backend from signed payloads and URL parameters, so an
// unknown value must never become part of a hostname.
const assertNetwork = (network) => {
  if (typeof network !== "string" || !Object.prototype.hasOwnProperty.call(networkNameMap, network)) {
    throw new Error("Network is not supported");
  }
  return network;
};

// TzKT API base per network; TZKT_API_<NETWORK> overrides it (local sandbox)
const tzktApi = (network) => {
  assertNetwork(network);
  return (process.env[`TZKT_API_${network.toUpperCase()}`] || `https://api.${networkNameMap[network]}.tzkt.io`).replace(/\/$/, "");
};

const getTokenMetadata = async (contractAddress, network, tokenId) => {
  const url = `${tzktApi(network)}/v1/tokens?contract=${contractAddress}&tokenId=${tokenId ?? 0}`;

  const response = await axios.get(url);

  if (response.status > 299) {
    const errorId = nanoid()
    const responseData = response?.data
    console.log("getTokenMetadata", contractAddress, network, tokenId, responseData, response.status)
    throw new Error(`Failed to fetch proposals from BakingBad API: ${errorId}`);
  }

  const resultTokenDataTzkt = response.data;
  const tokenData = resultTokenDataTzkt[0];

  return tokenData;
};

module.exports = {
  getTokenMetadata,
  rpcNodes,
  getRpcUrl,
  tzktApi,
  assertNetwork,
  networkNameMap,
};
