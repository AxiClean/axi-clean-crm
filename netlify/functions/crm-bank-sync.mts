import { refreshConnectedBanks } from '../server/connections.js';

export default async () => {
  await refreshConnectedBanks();
};

export const config = { schedule: '*/5 * * * *' };
