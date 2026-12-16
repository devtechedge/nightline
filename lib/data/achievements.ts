import { AchievementDef } from '@/lib/game/types';

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-win', name: 'First Light', description: 'Win your first street race in Vesper City.', rewardCash: 2500 },
  { id: 'speed-demon', name: 'Triple Digit', description: 'Break 260 km/h on any Vesper boulevard.', rewardCash: 3000 },
  { id: 'hyper-speed', name: 'Terminal Velocity', description: 'Exceed 340 km/h in a single run.', rewardCash: 8000 },
  { id: 'drift-rookie', name: 'Sideways Entry', description: 'Bank a 15,000-point drift event score.', rewardCash: 3500 },
  { id: 'drift-master', name: 'Smoke Sovereign', description: 'Bank a 35,000-point drift event score.', rewardCash: 9000 },
  { id: 'drag-ace', name: 'Green Light Reflex', description: 'Finish a drag race with a reaction under 220ms.', rewardCash: 4000 },
  { id: 'escape-artist', name: 'Ghost Protocol', description: 'Successfully evade a police pursuit.', rewardCash: 4500 },
  { id: 'heat-survivor', name: 'Public Enemy', description: 'Evade 3 separate police pursuits.', rewardCash: 10000 },
  { id: 'extractor', name: 'Lockup Runner', description: 'Complete a high-risk Extraction recovery mission.', rewardCash: 12000 },
  { id: 'collector-3', name: 'Growing Fleet', description: 'Own 3 or more vehicles in your garage.', rewardCash: 6000 },
  { id: 'collector-6', name: 'Vesper Moguls', description: 'Own 6 or more vehicles in your garage.', rewardCash: 18000 },
  { id: 'tuner', name: 'Full Build', description: 'Upgrade any single vehicle slot to Elite/Tier 3.', rewardCash: 3500 },
  { id: 'week-2', name: 'Harbor Contender', description: 'Qualify for Week 2 of the campaign.', rewardCash: 7500 },
  { id: 'champion', name: 'Nightline Legend', description: 'Win the Vesper Grand Championship.', rewardCash: 50000 },
];
