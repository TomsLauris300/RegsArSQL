// Trials: optional challenge runs. Starting one performs a Depth Reset under a restriction.
// Reach the goal layer while the restriction holds to earn a permanent reward, then the run
// carries on as normal. Unlocked after the first Depth Reset.
export const TRIALS = [
  { id: 'lone',    name: 'Lone Ball',     goal: 30, rule: 'One ball in the air at a time. No multishot, no turrets', reward: '+2 magazine forever',
    restrict: m => { m.loneBall = true; m.noTurrets = true; }, perm: m => { m.ballsAdd += 2; } },
  { id: 'manual',  name: 'No Crew',       goal: 40, rule: 'No drones, turrets or companions', reward: 'Turrets deal +50% damage forever',
    restrict: m => { m.noCrew = true; }, perm: m => { m.turretDmgMul *= 1.5; } },
  { id: 'flat',    name: 'Flat Shots',    goal: 40, rule: 'Ricochet does nothing', reward: '+30% ricochet per bounce forever',
    restrict: m => { m.noRico = true; }, perm: m => { m.ricoAdd += 0.3; } },
  { id: 'glass',   name: 'Glass Wall',    goal: 35, rule: 'Blocks have 4x health but drop 3x loot', reward: '+25% resource drops forever',
    restrict: m => { m.hpMul *= 4; m.dropMul *= 3; }, perm: m => { m.dropMul *= 1.25; } },
  { id: 'blind',   name: 'Blind Fire',    goal: 35, rule: 'Spread is 4x wider', reward: '-25% spread forever',
    restrict: m => { m.spreadMul *= 4; }, perm: m => { m.spreadMul *= 0.75; } },
  { id: 'sprint',  name: 'Sprint',        goal: 45, rule: 'Reach layer 45 within 12 minutes of starting', reward: '+20% fire rate forever',
    restrict: m => { m.timeLimit = 720; }, perm: m => { m.rateMul *= 1.2; } },
];
export const trialById = id => TRIALS.find(t => t.id === id);
