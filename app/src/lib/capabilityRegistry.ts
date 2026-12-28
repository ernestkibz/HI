import rawManifest from './capability-manifest.generated.json' with { type: 'json' };
import type { CapabilityManifest, CapabilityStatus } from './types';

/**
 * Capability status manifest generated from
 * `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` by
 * `scripts/generate_capability_manifest.py`.
 *
 * The Rust backend embeds the same JSON file, so renderer and native sides
 * report the same IDs and statuses.
 */
export const CAPABILITY_MANIFEST = rawManifest as unknown as CapabilityManifest;

export const CAPABILITY_STATUS_LABELS: Record<CapabilityStatus, string> = {
  implemented: 'Implemented',
  partial: 'Partial',
  planned: 'Planned',
  unavailable: 'Unavailable',
  withdrawn: 'Withdrawn',
};

export const CAPABILITY_STATUS_ORDER: CapabilityStatus[] = [
  'implemented',
  'partial',
  'planned',
  'unavailable',
  'withdrawn',
];

export const CAPABILITY_ENVIRONMENT_LABELS: Record<string, string> = {
  office: 'Office',
  code: 'Code',
  design: 'Design',
  'architecture-drawing': 'Architecture Drawing',
  research: 'Research',
  clinical: 'Clinical',
  'shared-infrastructure': 'Shared Infrastructure',
  platform: 'Platform',
  'cross-environment': 'Cross-environment',
};

export function validateCapabilityManifest(manifest: CapabilityManifest): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const entry of manifest.capabilities) {
    if (seen.has(entry.id)) errors.push(`Duplicate capability id ${entry.id}`);
    seen.add(entry.id);
    if (!entry.title.trim()) errors.push(`${entry.id} has no title`);
    if (!entry.evidence.trim()) errors.push(`${entry.id} has no evidence`);
    if (!CAPABILITY_STATUS_ORDER.includes(entry.status)) {
      errors.push(`${entry.id} has an invalid status`);
    }
  }
  const counts = manifest.counts;
  const summed =
    counts.implemented + counts.partial + counts.planned + counts.unavailable + counts.withdrawn;
  if (counts.total !== manifest.capabilities.length) {
    errors.push(`Manifest count total ${counts.total} does not match ${manifest.capabilities.length} entries`);
  }
  if (summed !== counts.total) {
    errors.push(`Manifest status counts sum to ${summed}, expected ${counts.total}`);
  }
  return errors;
}
