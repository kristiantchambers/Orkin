/**
 * SIMULATED sighting reports for the Orkin prototype.
 *
 * Every report here is invented for demonstration. Locations are real places
 * in the Salish Sea and pod / matriline names follow real naming conventions,
 * but the reports, times, counts, observers and references are fictional.
 *
 * Intentional examples included:
 *  - Several independent observations of the same group (grp-biggs-t49a, grp-srkw-j)
 *  - One sighting reposted by several sources (cluster dup-dalco-1525)
 *  - A late-posted report about an earlier observation (s13)
 *  - Two different groups in different areas at similar times (T49As south, L pod north)
 *  - An uncertain location (s33)
 *  - A report with no identified pod (s32)
 *  - A machine-flagged acoustic detection awaiting review (s35)
 */
import type { SightingReport } from '../types';

type Raw = Omit<SightingReport, 'isSimulated' | 'relatedReportIds'> & { relatedReportIds?: string[] };

const SRC = {
  naturalist: 'Salish Naturalist Network (demo)',
  research: 'Field Research Team (demo)',
  community: 'Shore Observer Report (demo)',
  ferry: 'Ferry Observer Log (demo)',
  hydrophone: 'Hydrophone Network (demo)',
  social: 'Community Social Post (demo)',
  digest: 'Regional Sightings Digest (demo)',
} as const;

const RAW: Raw[] = [
  // ── J pod (Southern Residents) — Haro Strait into central Puget Sound, Oct 21–23 ──
  {
    id: 's01', observedAt: '2026-10-21T09:40:00-07:00', reportedAt: '2026-10-21T10:05:00-07:00',
    sourceType: 'research', sourceName: SRC.research, sourceReference: 'FRT-DEMO-2610-021',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 20, max: 25 },
    latitude: 48.515, longitude: -123.175, locationLabel: 'Haro Strait, off Lime Kiln Point', regionId: 'san-juans',
    locationPrecision: 'precise', precisionRadiusM: 250, direction: 'S', verificationStatus: 'confirmed',
    excerpt: 'J pod spread across about two kilometres, travelling south with the ebb. Several breaches near the kelp line.',
    duplicateClusterId: null,
  },
  {
    id: 's02', observedAt: '2026-10-21T13:15:00-07:00', reportedAt: '2026-10-21T13:40:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-114',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 15, max: 22 },
    latitude: 48.42, longitude: -123.08, locationLabel: 'South Haro Strait, off Cattle Point', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'SE', verificationStatus: 'confirmed',
    excerpt: 'Leaders heading southeast toward the eastern Strait. Tight resting line, slow and steady.',
    duplicateClusterId: null,
  },
  {
    id: 's03', observedAt: '2026-10-22T08:20:00-07:00', reportedAt: '2026-10-22T08:50:00-07:00',
    sourceType: 'research', sourceName: SRC.research, sourceReference: 'FRT-DEMO-2610-033',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 18, max: 24 },
    latitude: 48.14, longitude: -122.7, locationLabel: 'Admiralty Inlet, off Point Wilson', regionId: 'admiralty',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'S', verificationStatus: 'confirmed',
    excerpt: 'J pod entering Admiralty Inlet southbound. Photo-ID taken for several individuals.',
    duplicateClusterId: 'dup-j-wilson',
  },
  {
    id: 's04', observedAt: '2026-10-22T08:20:00-07:00', reportedAt: '2026-10-22T11:05:00-07:00',
    sourceType: 'social-repost', sourceName: SRC.digest, sourceReference: 'RSD-DEMO-1022-AM',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 18, max: 24 },
    latitude: 48.14, longitude: -122.7, locationLabel: 'Admiralty Inlet, off Point Wilson', regionId: 'admiralty',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'S', verificationStatus: 'confirmed',
    excerpt: 'Morning digest: researchers reported J pod at Point Wilson heading south (shared from field team report).',
    duplicateClusterId: 'dup-j-wilson',
  },
  {
    id: 's05', observedAt: '2026-10-22T12:40:00-07:00', reportedAt: '2026-10-22T13:02:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4471',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 10, max: 15 },
    latitude: 48.05, longitude: -122.63, locationLabel: 'Admiralty Inlet, off Bush Point', regionId: 'admiralty',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Many blows mid-channel from the Bush Point beach, moving south. Could hear them exhale.',
    duplicateClusterId: null,
  },
  {
    id: 's06', observedAt: '2026-10-22T16:55:00-07:00', reportedAt: '2026-10-22T17:20:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-131',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 12, max: 20 },
    latitude: 47.9, longitude: -122.5, locationLabel: 'Off Point No Point', regionId: 'central-sound',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Last light: whales still southbound past the lighthouse, spread out and foraging.',
    duplicateClusterId: null,
  },
  {
    id: 's07', observedAt: '2026-10-23T08:05:00-07:00', reportedAt: '2026-10-23T08:20:00-07:00',
    sourceType: 'ferry', sourceName: SRC.ferry, sourceReference: 'FOL-DEMO-ED-1023-01',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod (reported)', animalCount: { min: 8, max: 12 },
    latitude: 47.8, longitude: -122.45, locationLabel: 'Kingston–Edmonds ferry lane', regionId: 'central-sound',
    locationPrecision: 'approximate', precisionRadiusM: 1000, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Crew slowed for a group crossing ahead of the bow, southbound. Large male with a wavy fin.',
    duplicateClusterId: null,
  },
  {
    id: 's08', observedAt: '2026-10-23T10:30:00-07:00', reportedAt: '2026-10-23T10:48:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4502',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod (reported)', animalCount: { min: 6, max: 10 },
    latitude: 47.68, longitude: -122.45, locationLabel: 'Off Golden Gardens and Shilshole', regionId: 'seattle',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Watched from Golden Gardens with binoculars. Several fins well offshore, steady southbound pace.',
    duplicateClusterId: null,
  },
  {
    id: 's09', observedAt: '2026-10-23T12:20:00-07:00', reportedAt: '2026-10-23T12:31:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-140',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod', animalCount: { min: 15, max: 20 },
    latitude: 47.578, longitude: -122.44, locationLabel: 'Off Alki Point', regionId: 'seattle',
    locationPrecision: 'precise', precisionRadiusM: 400, direction: 'SW', verificationStatus: 'confirmed',
    excerpt: 'J pod rounding Alki toward West Seattle. Confirmed by saddle patch photos. Calm, beautiful pass.',
    duplicateClusterId: null,
  },
  {
    id: 's10', observedAt: '2026-10-23T13:45:00-07:00', reportedAt: '2026-10-23T14:02:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4519',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod (reported)', animalCount: { min: 6, max: 8 },
    latitude: 47.528, longitude: -122.42, locationLabel: 'Off Lincoln Park, West Seattle', regionId: 'seattle',
    locationPrecision: 'approximate', precisionRadiusM: 1000, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'From the Lincoln Park seawall: small groups surfacing mid-channel heading toward Fauntleroy.',
    duplicateClusterId: 'dup-j-lincoln',
  },
  {
    id: 's11', observedAt: '2026-10-23T13:45:00-07:00', reportedAt: '2026-10-23T14:30:00-07:00',
    sourceType: 'social-repost', sourceName: SRC.social, sourceReference: 'CSP-DEMO-88213',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod (reported)', animalCount: { min: 6, max: 8 },
    latitude: 47.528, longitude: -122.42, locationLabel: 'Off Lincoln Park, West Seattle', regionId: 'seattle',
    locationPrecision: 'approximate', precisionRadiusM: 1000, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Sharing a friend’s report: orcas off Lincoln Park about 45 minutes ago, heading south.',
    duplicateClusterId: 'dup-j-lincoln',
  },
  {
    id: 's12', observedAt: '2026-10-23T15:40:00-07:00', reportedAt: '2026-10-23T15:55:00-07:00',
    sourceType: 'ferry', sourceName: SRC.ferry, sourceReference: 'FOL-DEMO-SW-1023-04',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: 'J pod (reported)', animalCount: { min: 8, max: 14 },
    latitude: 47.48, longitude: -122.502, locationLabel: 'North Colvos Passage, near Southworth', regionId: 'vashon',
    locationPrecision: 'approximate', precisionRadiusM: 1000, direction: 'S', verificationStatus: 'corroborated',
    excerpt: 'Whales entering Colvos Passage southbound as the Southworth run departed.',
    duplicateClusterId: null,
  },
  {
    id: 's13', observedAt: '2026-10-23T17:30:00-07:00', reportedAt: '2026-10-24T08:10:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4560',
    population: 'southern-resident', groupId: 'grp-srkw-j', podLabel: null, animalCount: { min: 4, max: 6 },
    latitude: 47.43, longitude: -122.522, locationLabel: 'Colvos Passage, off Olalla', regionId: 'vashon',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'S', verificationStatus: 'unverified',
    excerpt: 'Posting late — last evening around 5:30 we saw a few orcas slowly heading south in Colvos from our deck.',
    duplicateClusterId: null, relatedReportIds: ['s12'],
  },

  // ── L pod members (Southern Residents) — west side of San Juan Island, today ──
  {
    id: 's14', observedAt: '2026-10-24T07:50:00-07:00', reportedAt: '2026-10-24T08:25:00-07:00',
    sourceType: 'hydrophone', sourceName: SRC.hydrophone, sourceReference: 'HN-DEMO-HARO-0751',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod calls (reviewed)', animalCount: null,
    latitude: 48.47, longitude: -123.12, locationLabel: 'Haro Strait West station (acoustic range)', regionId: 'san-juans',
    locationPrecision: 'acoustic-range', precisionRadiusM: 5000, direction: 'unknown', verificationStatus: 'confirmed',
    excerpt: 'Discrete calls consistent with L pod, reviewed by an analyst. Location is the listening range, not the whales.',
    duplicateClusterId: null,
  },
  {
    id: 's15', observedAt: '2026-10-24T08:40:00-07:00', reportedAt: '2026-10-24T08:58:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-152',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod', animalCount: { min: 6, max: 9 },
    latitude: 48.44, longitude: -123.07, locationLabel: 'Off Eagle Point, San Juan Island', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'L pod members northbound along the west side, close to shore at times.',
    duplicateClusterId: null,
  },
  {
    id: 's16', observedAt: '2026-10-24T10:15:00-07:00', reportedAt: '2026-10-24T10:21:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-155',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod', animalCount: { min: 6, max: 9 },
    latitude: 48.512, longitude: -123.17, locationLabel: 'Off Lime Kiln Point', regionId: 'san-juans',
    locationPrecision: 'precise', precisionRadiusM: 250, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'Passing the lighthouse northbound. One juvenile spy-hopping near the rocks.',
    duplicateClusterId: 'dup-l-limekiln',
  },
  {
    id: 's17', observedAt: '2026-10-24T10:15:00-07:00', reportedAt: '2026-10-24T10:42:00-07:00',
    sourceType: 'social-repost', sourceName: SRC.social, sourceReference: 'CSP-DEMO-88402',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod', animalCount: { min: 6, max: 9 },
    latitude: 48.512, longitude: -123.17, locationLabel: 'Off Lime Kiln Point', regionId: 'san-juans',
    locationPrecision: 'precise', precisionRadiusM: 250, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'Reposting: L pod passing Lime Kiln this morning, heading north.',
    duplicateClusterId: 'dup-l-limekiln',
  },
  {
    id: 's18', observedAt: '2026-10-24T12:30:00-07:00', reportedAt: '2026-10-24T12:44:00-07:00',
    sourceType: 'research', sourceName: SRC.research, sourceReference: 'FRT-DEMO-2610-047',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod', animalCount: { min: 7, max: 9 },
    latitude: 48.6, longitude: -123.235, locationLabel: 'North Haro Strait, off Kellett Bluff', regionId: 'san-juans',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'Foraging dives, then regrouping and continuing north. Photo-ID confirmed several L pod individuals.',
    duplicateClusterId: null,
  },
  {
    id: 's19', observedAt: '2026-10-24T14:50:00-07:00', reportedAt: '2026-10-24T15:05:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-161',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod (reported)', animalCount: { min: 5, max: 8 },
    latitude: 48.705, longitude: -123.24, locationLabel: 'Near Turn Point, Stuart Island', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'NE', verificationStatus: 'corroborated',
    excerpt: 'Rounding Turn Point toward Boundary Pass. Spread out, travelling.',
    duplicateClusterId: null,
  },

  // ── T49As (Bigg's) — East Passage to Dalco Passage, today ──
  {
    id: 's20', observedAt: '2026-10-24T11:40:00-07:00', reportedAt: '2026-10-24T11:58:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4571',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: null, animalCount: { min: 4, max: 5 },
    latitude: 47.45, longitude: -122.395, locationLabel: 'East Passage, off Des Moines', regionId: 'vashon',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'S', verificationStatus: 'unverified',
    excerpt: 'Four or five orcas heading south, one tall fin. Not sure which kind.',
    duplicateClusterId: null,
  },
  {
    id: 's21', observedAt: '2026-10-24T13:05:00-07:00', reportedAt: '2026-10-24T13:15:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-158',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As', animalCount: { min: 5, max: 5 },
    latitude: 47.385, longitude: -122.36, locationLabel: 'Off Point Robinson, Maury Island', regionId: 'vashon',
    locationPrecision: 'precise', precisionRadiusM: 400, direction: 'S', verificationStatus: 'confirmed',
    excerpt: 'Identified as the T49As. Long dives, irregular surfacing — typical hunting behavior.',
    duplicateClusterId: null,
  },
  {
    id: 's22', observedAt: '2026-10-24T14:10:00-07:00', reportedAt: '2026-10-24T14:26:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4583',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As (reported)', animalCount: { min: 4, max: 5 },
    latitude: 47.335, longitude: -122.43, locationLabel: 'South East Passage, off Dash Point', regionId: 'vashon',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'SW', verificationStatus: 'corroborated',
    excerpt: 'Small group angling southwest toward Point Defiance. Quiet water, easy to see.',
    duplicateClusterId: null,
  },
  {
    id: 's23', observedAt: '2026-10-24T15:25:00-07:00', reportedAt: '2026-10-24T15:33:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-163',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As', animalCount: { min: 5, max: 5 },
    latitude: 47.324, longitude: -122.53, locationLabel: 'Dalco Passage, off Point Defiance', regionId: 'dalco',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'W', verificationStatus: 'confirmed',
    excerpt: 'T49As in Dalco Passage heading west, close to the Point Defiance shoreline.',
    duplicateClusterId: 'dup-dalco-1525',
  },
  {
    id: 's24', observedAt: '2026-10-24T15:25:00-07:00', reportedAt: '2026-10-24T15:41:00-07:00',
    sourceType: 'social-repost', sourceName: SRC.social, sourceReference: 'CSP-DEMO-88517',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As', animalCount: { min: 5, max: 5 },
    latitude: 47.324, longitude: -122.53, locationLabel: 'Dalco Passage, off Point Defiance', regionId: 'dalco',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'W', verificationStatus: 'confirmed',
    excerpt: 'Shared from the naturalist network: T49As off Point Defiance heading west.',
    duplicateClusterId: 'dup-dalco-1525',
  },
  {
    id: 's25', observedAt: '2026-10-24T15:25:00-07:00', reportedAt: '2026-10-24T16:10:00-07:00',
    sourceType: 'social-repost', sourceName: SRC.digest, sourceReference: 'RSD-DEMO-1024-PM',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As', animalCount: { min: 5, max: 5 },
    latitude: 47.324, longitude: -122.53, locationLabel: 'Dalco Passage, off Point Defiance', regionId: 'dalco',
    locationPrecision: 'precise', precisionRadiusM: 300, direction: 'W', verificationStatus: 'confirmed',
    excerpt: 'Afternoon digest: Bigg’s killer whales (T49As) reported in Dalco Passage at 3:25 PM.',
    duplicateClusterId: 'dup-dalco-1525',
  },
  {
    id: 's26', observedAt: '2026-10-24T15:52:00-07:00', reportedAt: '2026-10-24T16:01:00-07:00',
    sourceType: 'ferry', sourceName: SRC.ferry, sourceReference: 'FOL-DEMO-PT-1024-07',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: 'T49As (reported)', animalCount: { min: 4, max: 5 },
    latitude: 47.324, longitude: -122.511, locationLabel: 'Mid Dalco Passage, Tahlequah ferry route', regionId: 'dalco',
    locationPrecision: 'approximate', precisionRadiusM: 800, direction: 'W', verificationStatus: 'corroborated',
    excerpt: 'Seen from the Tahlequah run, about midway across. Group surfacing together, westbound.',
    duplicateClusterId: null,
  },
  {
    id: 's27', observedAt: '2026-10-24T16:18:00-07:00', reportedAt: '2026-10-24T16:24:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4597',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: null, animalCount: { min: 4, max: 5 },
    latitude: 47.321, longitude: -122.522, locationLabel: 'Dalco Passage, viewed from Owen Beach', regionId: 'dalco',
    locationPrecision: 'approximate', precisionRadiusM: 700, direction: 'milling', verificationStatus: 'corroborated',
    excerpt: 'Circling in one area for ten minutes, lots of splashing. Possibly a hunt — keeping our distance on shore.',
    duplicateClusterId: null,
  },

  // ── T65As (Bigg's) — Rosario Strait, Oct 22–23 ──
  {
    id: 's28', observedAt: '2026-10-22T14:00:00-07:00', reportedAt: '2026-10-22T14:22:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-128',
    population: 'biggs', groupId: 'grp-biggs-t65a', podLabel: 'T65As', animalCount: { min: 5, max: 6 },
    latitude: 48.42, longitude: -122.76, locationLabel: 'South Rosario Strait', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'T65As northbound past the south end of Rosario, travelling fast.',
    duplicateClusterId: null,
  },
  {
    id: 's29', observedAt: '2026-10-22T17:20:00-07:00', reportedAt: '2026-10-22T17:46:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4489',
    population: 'biggs', groupId: 'grp-biggs-t65a', podLabel: 'T65As (reported)', animalCount: { min: 5, max: 6 },
    latitude: 48.52, longitude: -122.75, locationLabel: 'Rosario Strait, off Burrows Island', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'N', verificationStatus: 'corroborated',
    excerpt: 'Group of five or six moving north near the Burrows Island light.',
    duplicateClusterId: null,
  },
  {
    id: 's30', observedAt: '2026-10-23T09:10:00-07:00', reportedAt: '2026-10-23T09:24:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-137',
    population: 'biggs', groupId: 'grp-biggs-t65a', podLabel: 'T65As', animalCount: { min: 5, max: 6 },
    latitude: 48.6, longitude: -122.765, locationLabel: 'North Rosario Strait', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'NW', verificationStatus: 'confirmed',
    excerpt: 'Same group from yesterday evening, now in north Rosario. Successful seal hunt observed.',
    duplicateClusterId: null,
  },

  // ── Independent single reports (not associated with any group) ──
  {
    id: 's31', observedAt: '2026-10-20T15:30:00-07:00', reportedAt: '2026-10-20T15:44:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4401',
    population: 'unknown', groupId: null, podLabel: null, animalCount: { min: 1, max: 2 },
    latitude: 47.605, longitude: -122.37, locationLabel: 'Elliott Bay', regionId: 'seattle',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'unknown', verificationStatus: 'unverified',
    excerpt: 'Saw one tall black fin from the waterfront, then nothing. Couldn’t tell what type.',
    duplicateClusterId: null,
  },
  {
    id: 's32', observedAt: '2026-10-21T11:00:00-07:00', reportedAt: '2026-10-21T11:20:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-109',
    population: 'biggs', groupId: null, podLabel: null, animalCount: { min: 3, max: 3 },
    latitude: 47.285, longitude: -122.45, locationLabel: 'Commencement Bay, Tacoma', regionId: 'tacoma',
    locationPrecision: 'approximate', precisionRadiusM: 1000, direction: 'E', verificationStatus: 'confirmed',
    excerpt: 'Three Bigg’s killer whales; matriline not identified. Heading east along Ruston Way.',
    duplicateClusterId: null,
  },
  {
    id: 's33', observedAt: '2026-10-22T15:10:00-07:00', reportedAt: '2026-10-22T15:35:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4482',
    population: 'unknown', groupId: null, podLabel: null, animalCount: null,
    latitude: 47.6, longitude: -122.47, locationLabel: 'Somewhere between Alki and Bainbridge Island', regionId: 'seattle',
    locationPrecision: 'general-area', precisionRadiusM: 3500, direction: 'unknown', verificationStatus: 'unverified',
    excerpt: 'Saw blows far out mid-channel, maybe two or three. Too far to tell direction or count.',
    duplicateClusterId: null,
  },
  {
    id: 's34', observedAt: '2026-10-23T18:45:00-07:00', reportedAt: '2026-10-23T19:10:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4565',
    population: 'unknown', groupId: null, podLabel: null, animalCount: { min: 2, max: 3 },
    latitude: 47.815, longitude: -122.43, locationLabel: 'Off Edmonds', regionId: 'central-sound',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'N', verificationStatus: 'unverified',
    excerpt: 'Two or three orcas heading north at dusk. Light was going, could not see saddle patches.',
    duplicateClusterId: null,
  },
  {
    id: 's35', observedAt: '2026-10-24T05:12:00-07:00', reportedAt: '2026-10-24T05:13:00-07:00',
    sourceType: 'hydrophone', sourceName: SRC.hydrophone, sourceReference: 'HN-DEMO-ADMR-0512',
    population: 'unknown', groupId: null, podLabel: null, animalCount: null,
    latitude: 48.08, longitude: -122.66, locationLabel: 'Admiralty Inlet station (acoustic range)', regionId: 'admiralty',
    locationPrecision: 'acoustic-range', precisionRadiusM: 5000, direction: 'unknown', verificationStatus: 'machine-flagged',
    excerpt: 'Automated classifier flagged possible killer whale calls for 6 minutes. Awaiting human review.',
    duplicateClusterId: null,
  },
  {
    id: 's36', observedAt: '2026-10-20T10:05:00-07:00', reportedAt: '2026-10-20T10:30:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-097',
    population: 'biggs', groupId: null, podLabel: 'T137s (reported)', animalCount: { min: 3, max: 4 },
    latitude: 47.28, longitude: -122.541, locationLabel: 'Tacoma Narrows', regionId: 'tacoma',
    locationPrecision: 'approximate', precisionRadiusM: 800, direction: 'N', verificationStatus: 'confirmed',
    excerpt: 'Small Bigg’s group northbound under the Narrows bridges on the flood.',
    duplicateClusterId: null,
  },
  {
    id: 's37', observedAt: '2026-10-21T16:40:00-07:00', reportedAt: '2026-10-21T17:05:00-07:00',
    sourceType: 'ferry', sourceName: SRC.ferry, sourceReference: 'FOL-DEMO-FV-1021-02',
    population: 'biggs', groupId: null, podLabel: null, animalCount: { min: 2, max: 4 },
    latitude: 47.535, longitude: -122.415, locationLabel: 'Fauntleroy–Vashon ferry lane', regionId: 'vashon',
    locationPrecision: 'approximate', precisionRadiusM: 1200, direction: 'N', verificationStatus: 'unverified',
    excerpt: 'Crew reported a few orcas, probably Bigg’s, northbound near the Fauntleroy dock.',
    duplicateClusterId: null,
  },
];

/** Fill relatedReportIds: adjacent independent observations in the same group, plus explicit links. */
function withRelations(raw: Raw[]): SightingReport[] {
  const byGroup = new Map<string, Raw[]>();
  for (const r of raw) {
    if (!r.groupId) continue;
    const list = byGroup.get(r.groupId) ?? [];
    list.push(r);
    byGroup.set(r.groupId, list);
  }
  return raw.map((r) => {
    const related = new Set(r.relatedReportIds ?? []);
    if (r.groupId) {
      const group = (byGroup.get(r.groupId) ?? [])
        .filter((g) => g.sourceType !== 'social-repost')
        .sort((a, b) => a.observedAt.localeCompare(b.observedAt));
      const i = group.findIndex((g) => g.id === r.id || (r.duplicateClusterId && g.duplicateClusterId === r.duplicateClusterId));
      if (i > 0) related.add(group[i - 1].id);
      if (i >= 0 && i < group.length - 1) related.add(group[i + 1].id);
    }
    related.delete(r.id);
    return { ...r, relatedReportIds: [...related], isSimulated: true as const };
  });
}

export const SIMULATED_SIGHTINGS: SightingReport[] = withRelations(RAW);

/**
 * Predefined reports inserted by the "Simulate new report" demo action,
 * in order. Their reportedAt equals the demo clock.
 */
export const SIMULATED_INCOMING: SightingReport[] = [
  {
    id: 'n01', observedAt: '2026-10-24T16:33:00-07:00', reportedAt: '2026-10-24T16:40:00-07:00',
    sourceType: 'community', sourceName: SRC.community, sourceReference: 'SOR-DEMO-4602',
    population: 'biggs', groupId: 'grp-biggs-t49a', podLabel: null, animalCount: { min: 4, max: 5 },
    latitude: 47.318, longitude: -122.556, locationLabel: 'Off Point Defiance, toward Gig Harbor', regionId: 'dalco',
    locationPrecision: 'approximate', precisionRadiusM: 900, direction: 'W', verificationStatus: 'unverified',
    excerpt: 'Just saw them round the point heading west toward the Narrows. Still a small group, moving steadily.',
    duplicateClusterId: null, relatedReportIds: ['s27'], isSimulated: true,
  },
  {
    id: 'n02', observedAt: '2026-10-24T16:28:00-07:00', reportedAt: '2026-10-24T16:40:00-07:00',
    sourceType: 'naturalist', sourceName: SRC.naturalist, sourceReference: 'SNN-DEMO-2610-166',
    population: 'southern-resident', groupId: 'grp-srkw-l', podLabel: 'L pod', animalCount: { min: 5, max: 8 },
    latitude: 48.725, longitude: -123.12, locationLabel: 'Boundary Pass', regionId: 'san-juans',
    locationPrecision: 'approximate', precisionRadiusM: 1500, direction: 'E', verificationStatus: 'confirmed',
    excerpt: 'L pod members now in Boundary Pass heading east with the tide.',
    duplicateClusterId: null, relatedReportIds: ['s19'], isSimulated: true,
  },
  {
    id: 'n03', observedAt: '2026-10-24T16:37:00-07:00', reportedAt: '2026-10-24T16:40:00-07:00',
    sourceType: 'hydrophone', sourceName: SRC.hydrophone, sourceReference: 'HN-DEMO-DALC-1637',
    population: 'unknown', groupId: null, podLabel: null, animalCount: null,
    latitude: 47.33, longitude: -122.49, locationLabel: 'Dalco Passage station (acoustic range)', regionId: 'dalco',
    locationPrecision: 'acoustic-range', precisionRadiusM: 3000, direction: 'unknown', verificationStatus: 'machine-flagged',
    excerpt: 'Classifier flagged faint pulsed sounds. Bigg’s are often quiet while hunting; awaiting human review.',
    duplicateClusterId: null, relatedReportIds: [], isSimulated: true,
  },
];
