/**
 * Honest overview of data sources. Live reports come from Acartia; nothing
 * else is connected. Official links are included only where verified.
 */
import type { DataSource } from './types';

export const DATA_SOURCES: DataSource[] = [
  {
    id: 'acartia',
    name: 'Acartia',
    kind: 'Salish Sea cetacean data cooperative',
    statuses: ['connected'],
    url: 'https://acartia.io',
    description:
      'A data cooperative that pools real-time marine mammal sightings from Orca Network, Orcasound, Whale Alert (Conserve.io), Beam Reach and others, under a Creative Commons license and community guidelines.',
    proposedIntegration:
      'Connected. Orkin reads the past 7 days of sightings, keeps only orcas, and keeps each report’s contributor and reference. Observer names are left out. Direction, population and pod are shown only when the reporter states them.',
  },
  {
    id: 'orkin-demo',
    name: 'Orkin demo dataset',
    kind: 'Simulated reports (demo mode), history and hydrophone visuals',
    statuses: ['demo-data'],
    url: null,
    description:
      'Demo mode (?demo) shows an invented week of reports with a fixed clock. The Patterns and Listening pages still use illustrative data in every mode.',
    proposedIntegration: 'Served by the mock provider in demo mode only.',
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
    statuses: ['connected', 'via-acartia'],
    url: 'https://www.orcasound.net',
    description: 'A hydrophone network with live listening. Orkin plays its live streams, shows recent listener and OrcaHello flags, and turns listener flags of whale sounds into acoustic reports.',
    proposedIntegration: 'Connected through Orcasound’s public feeds and detections API and its live HLS streams. Machine (OrcaHello) flags are shown as activity only; listener flags are labelled as listener flags, not expert identifications.',
  },
  {
    id: 'orca-network',
    name: 'Orca Network',
    kind: 'Community sighting reports',
    statuses: ['via-acartia'],
    url: 'https://www.orcanetwork.org',
    description: 'Compiles public whale sighting reports from around Puget Sound and the wider Salish Sea.',
    proposedIntegration: 'Its reports reach Orkin through Acartia, credited to Orca Network on every report.',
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
