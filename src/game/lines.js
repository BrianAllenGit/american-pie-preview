// What the tired teenagers say. Captions only, no voice. Original lines.
export const COWORKER_NAME = 'Kyle';
export const COWORKER_LINES = [
  'Two pies for you, man.',
  'Here. They are hot. Probably.',
  'Grab these before the boss sees me sitting.',
  'Drive safe or whatever.',
  'That one is for the house with the dog. Good luck.',
  'Oven is acting weird again.',
  'Back already? Cool. Cool cool.',
];
export const CUSTOMER_LINES = [
  '...thanks.',
  'Oh. Pizza. Right.',
  'Keep the change. Or don\'t, whatever.',
  'Mom! Pizza guy!',
  'Took you long enough. Kidding.',
  'Sweet, thanks man.',
  'Hang on, let me find my wallet.',
  'You want a soda for the road? No? Okay.',
];
export const WRONG_HOUSE = 'Wrong house, hon. Try down the street.';
export const NIGHT_CREW = 'Night crew\'s got the rest.';
export const COLD = 'Pizza\'s a little cold.';

// On foot. Captions only; the same live region announces each once.
export const FOOT_LINES = {
  getOut: 'You get out of the car.',
  getIn: 'You get back in the car.',
  noRoom: 'No room to get out here. Pull forward a little.',
  enterShop: (name) => `You walk into ${name}.`,
  insideShop: 'The counter is straight ahead. Kyle is behind it.',
  leaveShop: 'You walk out into the lot.',
  atCounter: 'At the counter. Kyle looks up.',
  atPorch: (number) => `At the porch of number ${number}.`,
  onFootReset: 'You are on foot. Walk to the car and get in first.',
};
