import 'dotenv/config';
import path from 'node:path';

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  databasePath: path.resolve(process.env.DATABASE_PATH ?? './data/nalapoker.db'),

  azure: {
    orgUrl: trimSlash(process.env.AZURE_ORG_URL ?? ''),
    pat: process.env.AZURE_PAT ?? '',
    defaultProject: process.env.AZURE_DEFAULT_PROJECT || null,
    effortField: process.env.AZURE_EFFORT_FIELD || 'Microsoft.VSTS.Scheduling.Effort',
    bugEffortField: process.env.AZURE_BUG_EFFORT_FIELD || null,
    get configured(): boolean {
      return Boolean(process.env.AZURE_ORG_URL && process.env.AZURE_PAT);
    },
  },

  scrumMasterPassword: process.env.SCRUM_MASTER_PASSWORD || null,
} as const;

/** Campo de esforco correto para o tipo de work item. */
export function effortFieldFor(workItemType: string): string {
  if (workItemType.toLowerCase() === 'bug' && config.azure.bugEffortField) {
    return config.azure.bugEffortField;
  }
  return config.azure.effortField;
}
