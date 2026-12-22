import { sendDueTexts } from '../server/campaigns.js';

export default async () => {
  await sendDueTexts();
};

export const config = { schedule: '* * * * *' };
