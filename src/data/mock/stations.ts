/**
 * SIMULATED hydrophone listening stations and detections.
 * These are illustrative only: no audio feed is connected and the stations
 * are not the real hydrophones operated by any organization.
 */
import type { ListeningStation } from '../types';

export const STATIONS: ListeningStation[] = [
  {
    id: 'st-haro', name: 'Haro Strait West', generalLocation: 'West side of San Juan Island', regionId: 'san-juans',
    latitude: 48.47, longitude: -123.12, demoStatus: 'demo-streaming', seed: 7, isSimulated: true,
    detections: [
      { id: 'd-h1', detectedAt: '2026-10-24T07:50:00-07:00', kind: 'calls', review: 'human-confirmed', note: 'Discrete calls consistent with L pod. Linked to a sighting report.', linkedReportId: 's14', isSimulated: true },
      { id: 'd-h2', detectedAt: '2026-10-24T06:58:00-07:00', kind: 'clicks', review: 'human-confirmed', note: 'Echolocation clicks before calls began.', linkedReportId: null, isSimulated: true },
      { id: 'd-h3', detectedAt: '2026-10-23T22:14:00-07:00', kind: 'calls', review: 'human-rejected', note: 'Reviewed: vessel noise, not orca.', linkedReportId: null, isSimulated: true },
      { id: 'd-h4', detectedAt: '2026-10-21T09:12:00-07:00', kind: 'calls & clicks', review: 'human-confirmed', note: 'J pod vocalizing as they passed southbound.', linkedReportId: 's01', isSimulated: true },
    ],
  },
  {
    id: 'st-admiralty', name: 'Admiralty Inlet', generalLocation: 'Mid-inlet, between Whidbey Island and Marrowstone', regionId: 'admiralty',
    latitude: 48.08, longitude: -122.66, demoStatus: 'demo-streaming', seed: 19, isSimulated: true,
    detections: [
      { id: 'd-a1', detectedAt: '2026-10-24T05:12:00-07:00', kind: 'calls', review: 'machine-flagged', note: 'Classifier flagged possible killer whale calls for 6 minutes. Awaiting human review.', linkedReportId: 's35', isSimulated: true },
      { id: 'd-a2', detectedAt: '2026-10-22T08:31:00-07:00', kind: 'calls', review: 'human-confirmed', note: 'Southern Resident calls while J pod entered the inlet.', linkedReportId: 's03', isSimulated: true },
      { id: 'd-a3', detectedAt: '2026-10-22T03:40:00-07:00', kind: 'whistles', review: 'human-rejected', note: 'Reviewed: likely harbor porpoise and machinery.', linkedReportId: null, isSimulated: true },
    ],
  },
  {
    id: 'st-elliott', name: 'Elliott Bay', generalLocation: 'Off the Seattle waterfront', regionId: 'seattle',
    latitude: 47.6, longitude: -122.37, demoStatus: 'demo-quiet', seed: 31, isSimulated: true,
    detections: [
      { id: 'd-e1', detectedAt: '2026-10-23T12:44:00-07:00', kind: 'calls', review: 'human-confirmed', note: 'Faint calls as J pod rounded Alki.', linkedReportId: 's09', isSimulated: true },
      { id: 'd-e2', detectedAt: '2026-10-20T15:20:00-07:00', kind: 'clicks', review: 'machine-flagged', note: 'Brief click train flagged by classifier. Not yet reviewed.', linkedReportId: null, isSimulated: true },
    ],
  },
  {
    id: 'st-dalco', name: 'Dalco Passage', generalLocation: 'Between Point Defiance and Vashon Island', regionId: 'dalco',
    latitude: 47.33, longitude: -122.49, demoStatus: 'demo-streaming', seed: 43, isSimulated: true,
    detections: [
      { id: 'd-d1', detectedAt: '2026-10-24T15:31:00-07:00', kind: 'clicks', review: 'machine-flagged', note: 'Possible clicks during the T49A sightings. Bigg’s are often quiet; awaiting review.', linkedReportId: null, isSimulated: true },
      { id: 'd-d2', detectedAt: '2026-10-23T19:05:00-07:00', kind: 'calls', review: 'human-rejected', note: 'Reviewed: sea lion vocalizations.', linkedReportId: null, isSimulated: true },
      { id: 'd-d3', detectedAt: '2026-10-21T10:48:00-07:00', kind: 'calls', review: 'human-confirmed', note: 'Short call bout, Bigg’s-type calls after a hunt.', linkedReportId: null, isSimulated: true },
    ],
  },
];
