export interface Preset {
  id: string;
  title: string;
  subject: string;
  blurb: string;
  text: string;
}

export const PRESETS: Preset[] = [
  {
    id: 'calculus',
    title: 'Calculus Integration Lesson',
    subject: 'Mathematics',
    blurb: 'u-substitution, definite integrals and the Fundamental Theorem of Calculus.',
    text: `Integration by substitution, which is the inverse of the chain rule, allows one to evaluate an antiderivative whenever the integrand can be expressed as a composite function multiplied by the derivative of its inner function, and it is therefore indispensable for transforming apparently intractable expressions into elementary forms. Consider the definite integral $\\int_0^1 2x e^{x^2} dx$, where the substitution $u = x^2$ yields $du = 2x\\, dx$, so that the limits of integration transform from $x = 0$ and $x = 1$ to $u = 0$ and $u = 1$ respectively.

Consequently the integral reduces to $\\int_0^1 e^u du = e - 1$, an evaluation that would be considerably more laborious without the change of variables. The Fundamental Theorem of Calculus, which establishes that differentiation and integration are inverse operations, guarantees that $\\int_a^b f(x) dx = F(b) - F(a)$ whenever $F$ is any antiderivative of the continuous function $f$ on the closed interval.

When the rate of change is described by $\\frac{dy}{dx} = 3x^2$, the general solution is $y = x^3 + C$. Students frequently conflate the indefinite and definite forms, so it is essential to remember that a definite integral produces a number, representing signed area, whereas an indefinite integral produces a family of functions that differ by a constant. To locate critical points of a smooth function you must solve $x^2 - 5x + 6 = 0$ and verify that the discriminant satisfies $b^2 - 4ac > 0$, because the quadratic formula $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ otherwise yields complex roots. Finally, remember the inequality $|x - 3| < 5$ describes every value within five units of three, and that $\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$ underpins every trigonometric derivative.`,
  },
  {
    id: 'chemistry',
    title: 'Organic Chemistry Lab Safety',
    subject: 'Chemistry',
    blurb: 'Solvent handling, PPE, concentration and pH calculations before the first lab.',
    text: `Prior to commencing any organic synthesis, every student must demonstrate familiarity with the Safety Data Sheet for each reagent, since volatile solvents such as diethyl ether and dichloromethane present simultaneous flammability and inhalation hazards that necessitate manipulation exclusively within a properly functioning fume hood. Chemical splash goggles, a flame-resistant laboratory coat, and nitrile gloves constitute the minimum personal protective equipment, and open-toed footwear is strictly prohibited because spilled corrosives can cause serious injury before the affected clothing can be removed.

Concentrations are expressed as molarity, defined by $M = \\frac{n}{V}$, where $n$ is the amount of solute in moles and $V$ is the volume of solution in litres; when you dilute a stock solution you must apply $M_1 V_1 = M_2 V_2$ and always add concentrated acid to water, never water to concentrated acid, because the exothermic dissolution can cause violent boiling and spattering.

The acidity of an aqueous solution is quantified by $pH = -\\log_{10}[H^+]$, so a hydrogen ion concentration of $1 \\times 10^{-3}$ moles per litre corresponds to a pH of 3. Waste must be segregated into halogenated and non-halogenated containers, which are labelled immediately, and under no circumstances should organic liquids be poured down the sink. If a chemical contacts your skin or eyes, proceed directly to the emergency shower or eyewash station, flush continuously for at least fifteen minutes, and notify the instructor, who will arrange medical attention whenever necessary.`,
  },
  {
    id: 'algorithms',
    title: 'CS Algorithms Lecture',
    subject: 'Computer Science',
    blurb: 'Divide-and-conquer, recurrences and asymptotic complexity of merge sort.',
    text: `Divide-and-conquer algorithms, which recursively partition a problem into smaller independent subproblems, solve each partition individually, and subsequently combine the partial solutions, are analysed by expressing their running time as a recurrence relation whose asymptotic behaviour can be determined through the Master Theorem. Merge sort exemplifies this paradigm: it bisects an array of $n$ elements, recursively sorts both halves, and merges the sorted halves in linear time, producing the recurrence $T(n) = 2T(\\frac{n}{2}) + n$ with the base case $T(1) = 1$.

Because the recursion tree has $\\log_2 n$ levels and every level performs $n$ units of work in total, the running time is $O(n \\log n)$, which is asymptotically superior to the quadratic $O(n^2)$ behaviour of insertion sort whenever the input size grows large. Formally, we must demonstrate that $T(n) \\leq c n \\log n$ for some constant $c > 0$ and all $n \\geq n_0$, a proof that proceeds by induction on the input size.

Although merge sort guarantees optimal comparison-based performance, it requires $\\Theta(n)$ auxiliary memory, whereas quicksort sorts in place and achieves an expected running time of $O(n \\log n)$ but degrades to $O(n^2)$ on adversarial pivot selections, so practitioners frequently randomise the pivot. The total work across the recursion can also be written as $\\sum_{i=0}^{\\log n} n = n \\log n$, which provides an intuitive picture of why halving a problem repeatedly is so powerful.`,
  },
];
