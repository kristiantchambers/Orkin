/**
 * Honest overview of data sources. Nothing here is connected.
 * Official links are included only where verified.
 */
import type { DataSource } from './types';

export const DATA_SOURCES: DataSource[] = [
  {
    id: 'orkin-demo',
    name: 'Orkin demo dataset',
    kind: 'Simulated reports, history and detections',
    statuses: ['demo-data'],
    url: null,
    description:
      'Every sighting, monthly count, hydrophone detection and source reference shown in this prototype is invented for demonstration. Places are real; reports are not.',
    proposedIntegration: 'Served by the mock provider. Will be replaced by permitted feeds through the same provider interface.',
  },
  {
    id: 'whale-museum',
    name: 'The Whale Museum',
    kind: 'Sightings archive and reporting hotline',
    statuses: ['potential-integration', 'requires-access-review', 'not-connected'],
    url: 'https://whalemuseum.org',
    description: 'A long-running Salish Sea sightings archive and public reporting line based in Friday Harbor.',
    proposedIntegration: 'Request a data-sharing agreement covering recent and historical sightings, attribution and update frequency.',
  },
  {
    id: 'orcasound',
    name: 'Orcasound',
    kind: 'Hydrophone network',
    statuses: ['potential-integration', 'requires-access-review', 'not-connected'],
    url: 'https://www.orcasound.net',
    description: 'A hydrophone network with live listening. Orkin’s Listening view links to it for real audio and keeps its own visuals simulated.',
    proposedIntegration: 'Use detection data only through channels Orcasound publishes or approves, labelling machine and human review clearly.',
  },
  {
    id: 'orca-network',
    name: 'Orca Network',
    kind: 'Community sighting reports',
    statuses: ['potential-integration', 'requires-access-review', 'not-connected'],
    url: 'https://www.orcanetwork.org',
    description: 'Compiles public whale sighting reports from around Puget Sound and the wider Salish Sea.',
    proposedIntegration: 'Ask permission to ingest compiled reports with source attribution and links back to original posts.',
  },
  {
    id: 'ocean-wise',
    name: 'Ocean Wise',
    kind: 'Sightings reporting program',
    statuses: ['potential-integration', 'requires-access-review', 'not-connected'],
    url: 'https://ocean.org',
    description: 'A conservation organization that runs whale sighting reporting programs in British Columbia and Washington waters.',
    proposedIntegration: 'Explore a partner agreement for aggregated or delayed sighting data suitable for public display.',
  },
  {
    id: 'reddit',
    name: 'Reddit (approved access only)',
    kind: 'Community discussion',
    statuses: ['requires-access-review', 'not-connected'],
    url: 'https://www.redditinc.com/policies/data-api-terms',
    urlLabel: 'Reddit Data API terms',
    description: 'Some observers post sightings in regional communities. Orkin does not scrape Reddit.',
    proposedIntegration: 'Only via Reddit’s official Data API under its terms, with a reviewed use case and respect for each community’s rules.',
  },
  {
    id: 'facebook-groups',
    name: 'Facebook groups',
    kind: 'Community discussion',
    statuses: ['not-connected'],
    url: null,
    description: 'Many sightings are shared in groups. Group posts are not available for automated collection without permission, and Orkin will not scrape them.',
    proposedIntegration: 'Not planned. Observers could be invited to submit reports directly, with consent.',
  },
  {
    id: 'partners',
    name: 'Other authorized partner feeds',
    kind: 'Operators, researchers, direct submissions',
    statuses: ['potential-integration', 'requires-access-review', 'not-connected'],
    url: null,
    description: 'For example: whale-watch operator logs, ferry crew reports, research teams, or a consent-based direct submission form.',
    proposedIntegration: 'Each would be a separate provider adapter with its own agreement, rate limits, attribution and verification rules.',
  },
];
