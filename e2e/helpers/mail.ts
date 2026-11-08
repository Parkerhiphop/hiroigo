const MAIL_API = process.env.E2E_MAIL_API ?? "http://127.0.0.1:54324";

type MailSummary = {
  ID?: string;
  To?: { Address?: string }[];
};

export async function waitForMagicLink(email: string): Promise<string> {
  const deadline = Date.now() + 25_000;
  let lastError = "no message";

  while (Date.now() < deadline) {
    try {
      const link = await findMagicLink(email);
      if (link) return link;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  throw new Error(`No magic link for ${email} (${lastError})`);
}

async function findMagicLink(email: string): Promise<string | null> {
  const listResponse = await fetch(`${MAIL_API}/api/v1/messages`);
  if (!listResponse.ok) {
    throw new Error(`mail API ${listResponse.status}`);
  }
  const list = (await listResponse.json()) as { messages?: MailSummary[] };
  const message = (list.messages ?? []).find((item) =>
    item.To?.some((to) => to.Address?.toLowerCase() === email.toLowerCase()),
  );
  if (!message?.ID) return null;

  const detailResponse = await fetch(`${MAIL_API}/api/v1/message/${message.ID}`);
  if (!detailResponse.ok) {
    throw new Error(`mail message ${detailResponse.status}`);
  }
  const detail = (await detailResponse.json()) as { HTML?: string; Text?: string };
  const decoded = `${detail.HTML ?? ""}\n${detail.Text ?? ""}`.replaceAll("&amp;", "&");
  const urls = [...decoded.matchAll(/https?:\/\/[^\s"'<>]+/g)].map((match) => match[0]);
  return (
    urls.find((url) => url.includes("/auth/v1/verify") || url.includes("token=")) ??
    urls[0] ??
    null
  );
}
