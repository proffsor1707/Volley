export function createRoundRobinSchedule(teams) {
  const wheel = [...teams];
  if (wheel.length % 2 !== 0) wheel.push(null);

  const rounds = [];
  for (let roundNumber = 1; roundNumber < wheel.length; roundNumber += 1) {
    const matches = [];
    let byeTeam = null;
    for (let index = 0; index < wheel.length / 2; index += 1) {
      const teamA = wheel[index];
      const teamB = wheel[wheel.length - 1 - index];
      if (teamA === null || teamB === null) {
        byeTeam = teamA || teamB;
      } else {
        matches.push({ teamA, teamB });
      }
    }
    rounds.push({ roundNumber, matches, byeTeam });
    wheel.splice(1, 0, wheel.pop());
  }
  return rounds;
}

export function createKnockoutOpeningRound(teams) {
  const bracketSize = 2 ** Math.ceil(Math.log2(teams.length));
  let seedOrder = [1, 2];
  for (let size = 2; size < bracketSize; size *= 2) {
    seedOrder = seedOrder.flatMap((seed) => [seed, size * 2 + 1 - seed]);
  }

  const seededTeams = seedOrder.map((seed) => ({
    seed,
    team: teams[seed - 1] || null
  }));
  const fixtures = [];
  const slots = [];
  const byes = [];

  for (let index = 0; index < seededTeams.length; index += 2) {
    const first = seededTeams[index];
    const second = seededTeams[index + 1];
    if (first.team && second.team) {
      const fixtureIndex = fixtures.length;
      fixtures.push({ teamA: first.team, teamB: second.team });
      slots.push({ fixtureIndex });
    } else {
      const advancing = first.team ? first : second;
      slots.push({ team: advancing.team });
      byes.push({ team: advancing.team, seed: advancing.seed });
    }
  }

  return { bracketSize, fixtures, slots, byes };
}

export function tournamentMatchCount(format, teamCount) {
  return format === 'round-robin'
    ? teamCount * (teamCount - 1) / 2
    : teamCount - 1;
}

export function tournamentRoundCount(format, teamCount) {
  return format === 'round-robin'
    ? teamCount % 2 === 0 ? teamCount - 1 : teamCount
    : Math.ceil(Math.log2(teamCount));
}
