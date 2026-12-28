export const JUPITER_REFERRAL_ACCOUNT =
  import.meta.env.VITE_JUPITER_REFERRAL_ACCOUNT ||
  "9JCFpj6GU9PTSSiWU3RSNnXU3wSnteHkQTrcFjUazFj3";

export const JUPITER_FEE_BPS = Number(
  import.meta.env.VITE_JUPITER_FEE_BPS || 50
);

export function buildJupiterQuoteUrl(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps?: number;
}) {
  const url = new URL("https://quote-api.jup.ag/v6/quote");
  url.searchParams.set("inputMint", params.inputMint);
  url.searchParams.set("outputMint", params.outputMint);
  url.searchParams.set("amount", params.amount);
  url.searchParams.set("slippageBps", String(params.slippageBps ?? 100));
  url.searchParams.set("platformFeeBps", String(JUPITER_FEE_BPS));
  return url.toString();
}

export async function buildJupiterSwapTx(params: {
  quoteResponse: unknown;
  userPublicKey: string;
}) {
  const res = await fetch("https://quote-api.jup.ag/v6/swap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quoteResponse: params.quoteResponse,
      userPublicKey: params.userPublicKey,
      wrapAndUnwrapSol: true,
      feeAccount: JUPITER_REFERRAL_ACCOUNT,
    }),
  });

  if (!res.ok) {
    throw new Error(`Jupiter swap failed: ${res.status}`);
  }

  return res.json();
}
