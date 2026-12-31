/**
 * What ordinary golfers do with a driver, from TrackMan's own averages.
 *
 * The tour is the ideal; this is where everybody else is on the way to it.
 *
 * PROVENANCE. TrackMan's "Trackman Combine Averages", printed on its club speed,
 * ball speed, launch angle and spin rate pages (September 2024). TrackMan gives no
 * sample size, and a handicap there is an average of golfers, not a requirement.
 * Its smash figures are left out: the scratch man's 1.49 does not match his own
 * 161 mph of ball from 110 of club.
 */
export interface DriverGroup { who: string; clubSpeed: number; ballSpeed: number; launchAngle: number; spinRate: number }

export const DRIVER_GROUPS: Record<'men' | 'women', DriverGroup[]> = {
  men: [
    { who: 'Scratch', clubSpeed: 110, ballSpeed: 161, launchAngle: 11.2, spinRate: 2896 },
    { who: '5 handicap', clubSpeed: 101, ballSpeed: 147, launchAngle: 11.2, spinRate: 2987 },
    { who: '10 handicap', clubSpeed: 95, ballSpeed: 138, launchAngle: 11.9, spinRate: 3192 },
    { who: 'Average, 14.5', clubSpeed: 94, ballSpeed: 133, launchAngle: 12.6, spinRate: 3275 },
    { who: 'Bogey golfer', clubSpeed: 92, ballSpeed: 131, launchAngle: 12.1, spinRate: 3127 },
  ],
  women: [
    { who: 'Scratch', clubSpeed: 90, ballSpeed: 131, launchAngle: 12.7, spinRate: 2831 },
    { who: '5 handicap', clubSpeed: 87, ballSpeed: 125, launchAngle: 12.0, spinRate: 3027 },
    { who: '10 handicap', clubSpeed: 83, ballSpeed: 119, launchAngle: 12.4, spinRate: 3207 },
    { who: '15 handicap', clubSpeed: 79, ballSpeed: 111, launchAngle: 13.6, spinRate: 3287 },
  ],
};
