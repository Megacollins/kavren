'use client';

// Minimal EIP-1193 wallet helpers (OKX Wallet, MetaMask, any injected wallet). Only used for
// optional on-chain features; nothing in Kavren requires a wallet to play.

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<any> };

export function injected(): Eip1193 | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.okxwallet ?? w.ethereum ?? null;
}

export async function connectXLayer(): Promise<{ provider: Eip1193; address: `0x${string}` }> {
  const provider = injected();
  if (!provider) throw new Error('No browser wallet found. Install OKX Wallet or MetaMask, or open this page in a wallet browser.');
  const [address] = await provider.request({ method: 'eth_requestAccounts' });
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] });
  } catch (e: any) {
    if (e?.code === 4902) {
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: '0xc4', chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: ['https://rpc.xlayer.tech'], blockExplorerUrls: ['https://www.okx.com/web3/explorer/xlayer'] }],
      });
    } else throw new Error('Please switch your wallet to X Layer.');
  }
  return { provider, address };
}

/** eth_signTypedData_v4 with the EIP712Domain type added, as wallets expect. */
export async function signTypedData(provider: Eip1193, address: string, td: { domain: any; types: any; primaryType: string; message: any }): Promise<`0x${string}`> {
  const payload = {
    ...td,
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
      ],
      ...td.types,
    },
  };
  return provider.request({ method: 'eth_signTypedData_v4', params: [address, JSON.stringify(payload)] });
}
