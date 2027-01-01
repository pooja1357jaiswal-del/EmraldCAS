import type { ChannelProviderStatus, OutreachChannel } from "../types";
import { EmailOutreachProvider } from "./email/index";
import { InstagramOutreachProvider } from "./instagram/index";
import { LinkedInOutreachProvider } from "./linkedin/index";
import type { OutreachChannelProvider } from "./types";
import { VoiceOutreachProvider } from "./voice/index";
import { WhatsAppOutreachProvider } from "./whatsapp/index";

const providers: Record<OutreachChannel, OutreachChannelProvider> = {
  email: new EmailOutreachProvider(),
  whatsapp: new WhatsAppOutreachProvider(),
  linkedin: new LinkedInOutreachProvider(),
  instagram: new InstagramOutreachProvider(),
  voice: new VoiceOutreachProvider(),
};

export function getOutreachProvider(
  channel: OutreachChannel,
): OutreachChannelProvider {
  return providers[channel];
}

export function listAllChannelProviderStatuses(): ChannelProviderStatus[] {
  return (Object.keys(providers) as OutreachChannel[]).map((ch) =>
    providers[ch].getStatus(),
  );
}
