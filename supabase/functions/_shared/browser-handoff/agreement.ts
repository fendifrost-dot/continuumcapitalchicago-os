import { HandoffError, type PortalId, portalById } from "./types.ts";

export const AGREEMENT_VERSION = "2026-12-07.1";

export type Agreement = {
  version: string;
  title: string;
  text: string;
};

export function sessionAgreement(portal: PortalId): Agreement {
  const label = portalById(portal).label;
  return {
    version: AGREEMENT_VERSION,
    title: "Authorization to file this complaint",
    text: [
      `You authorize Continuum Capital Chicago and Fendi Frost to prepare and submit a consumer complaint to the ${label} on your behalf, at your request.`,
      `You will sign in to your own ${label} account in the browser on this page, including any two-factor code the site sends you. Continuum Capital will not store your password. Continuum staff and the assistant that files the complaint use that signed-in browser only after you choose "I'm signed in, hand over."`,
      "This session is logged. The log stores the name you type, the time, a network address, the browser you used to open this page, and this agreement version. It does not store your password, your Social Security number, or a video of you typing.",
      "You can revoke this authorization before the complaint is submitted by choosing Stop and revoke on this page, or by telling Continuum Capital. Revoking stops the browser. This link expires on its own and can start only one browser session.",
      "Continuum Capital assists you. The complaint is yours. You are responsible for it being accurate.",
    ].join("\n\n"),
  };
}

export function standingAgreement(): Agreement {
  return {
    version: AGREEMENT_VERSION,
    title: "Authorization to file complaints for me",
    text: [
      "You authorize Continuum Capital Chicago and Fendi Frost to prepare and submit consumer complaints on your behalf, at your request, including future complaints until you revoke this authorization.",
      "You authorize them to sign in to your own consumer-portal account (such as the Consumer Financial Protection Bureau or a state attorney general) when you have asked them to file. Continuum Capital will not store your password.",
      "Each session is logged: the time, this agreement version, and the actions taken to prepare the complaint. The log does not store your password, your Social Security number, or a video of you typing.",
      "You can revoke this authorization at any time by telling Continuum Capital or by using a revoke control Continuum sends you. Revoking stops Continuum from starting a new complaint session. A session already in progress stops when you or Continuum stops it.",
      "Continuum Capital assists you. Each complaint is yours. You are responsible for it being accurate.",
    ].join("\n\n"),
  };
}

export function attestationAgreement(): Agreement {
  return {
    version: AGREEMENT_VERSION,
    title: "Written authorization on file",
    text: [
      "I am an administrator of Continuum Capital Chicago. I attest that this client has given written authorization for Continuum Capital Chicago and Fendi Frost to prepare and submit consumer complaints on the client's behalf, and that the written authorization is the document attached to this record.",
      "Continuum Capital will not store the client's password. The client may revoke this authorization. Each browser session is logged without the client's password or Social Security number.",
    ].join("\n\n"),
  };
}

export function agreementForPurpose(
  purpose: "client_login" | "standing_consent" | "master",
  portal: PortalId,
): Agreement {
  if (purpose === "standing_consent") return standingAgreement();
  if (purpose === "client_login") return sessionAgreement(portal);
  throw new HandoffError(400, "no_agreement", "This link does not ask the client to sign.");
}
