// Prepare a reviewable minimal IAM setup. Does NOT execute any cloud command.
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
const root = path.resolve(import.meta.dirname, '..')
const env = { ...parseEnv(fs.readFileSync(path.join(root, '.env.local'), 'utf8')), ...process.env }
for (const key of ['GCP_PROJECT_ID', 'GCP_PROJECT_NUMBER', 'GCP_WORKLOAD_IDENTITY_POOL_ID', 'ANALYTICS_VERCEL_TEAM_SLUG', 'ANALYTICS_VERCEL_PROJECT_NAME']) if (!/^[a-zA-Z0-9_-]+$/.test(env[key] || '')) throw new Error(`Invalid/missing ${key}`)
const role = 'MC361AnalyticsSeriesReader'
const project = env.GCP_PROJECT_ID
const member = `principal://iam.googleapis.com/projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/subject/owner:${env.ANALYTICS_VERCEL_TEAM_SLUG}:project:${env.ANALYTICS_VERCEL_PROJECT_NAME}:environment:production`
const script = `#!/usr/bin/env bash
set -euo pipefail
# Review before executing in Google Cloud Shell as the project owner.
# Only ONE runtime permission, ONE project, ONE production subject.
# No API enabling, billing, account keys, general admin roles or deployment.
project='${project}'
role='${role}'
member='${member}'
if gcloud iam roles describe "$role" --project="$project" --format=json > /tmp/mc361-series-role.json 2>/dev/null; then
  python3 -c 'import json; r=json.load(open("/tmp/mc361-series-role.json")); assert r.get("includedPermissions")==["monitoring.timeSeries.list"] and not r.get("deleted",False), "Existing role differs; stop and review"'
else
  gcloud iam roles create "$role" --project="$project" --title='MC361 analytics series reader' --description='Read metric time series only; production WIF subject' --permissions=monitoring.timeSeries.list --stage=GA
fi
gcloud projects add-iam-policy-binding "$project" --member="$member" --role="projects/$project/roles/$role" --condition=None
echo 'Minimal production subject binding configured. No billing or API settings changed.'
`
const directory = path.join(root, '.tmp/analytics-production')
fs.mkdirSync(directory, { recursive: true })
fs.writeFileSync(path.join(directory, 'monitoring-production-setup.sh'), script)
console.log('Prepared .tmp/analytics-production/monitoring-production-setup.sh for review and execution in Cloud Shell. No cloud changes performed; no credentials included.')
