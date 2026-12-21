export const MOTION_TIMING = Object.freeze({
  instant: 0,
  micro: 0.08,
  feedback: 0.1,
  exit: 0.09,
  enter: 0.14,
  panel: 0.16,
});

export const MOTION_EASE = Object.freeze({
  standard: Object.freeze([0.16, 1, 0.3, 1]),
  enter: Object.freeze([0.16, 1, 0.3, 1]),
  exit: Object.freeze([0.4, 0, 1, 1]),
});

export const MOTION_DISTANCE = Object.freeze({
  subtle: 4,
  standard: 8,
  panel: 10,
});

export const MOTION_DELAY = Object.freeze({
  none: 0,
  relatedSection: 0.04,
});

export const MOTION_STAGGER = Object.freeze({
  tight: 0.025,
  standard: 0.04,
});

export const MOTION_TRANSITION = Object.freeze({
  micro: Object.freeze({ duration: MOTION_TIMING.micro, ease: MOTION_EASE.standard }),
  feedback: Object.freeze({ duration: MOTION_TIMING.feedback, ease: MOTION_EASE.standard }),
  enter: Object.freeze({ duration: MOTION_TIMING.enter, ease: MOTION_EASE.enter }),
  exit: Object.freeze({ duration: MOTION_TIMING.exit, ease: MOTION_EASE.exit }),
  panel: Object.freeze({ duration: MOTION_TIMING.panel, ease: MOTION_EASE.enter }),
  layout: Object.freeze({ type: 'spring', stiffness: 500, damping: 42, mass: 0.7 }),
});

export const MOTION_VARIANTS = Object.freeze({
  fade: Object.freeze({
    hidden: Object.freeze({ opacity: 0 }),
    visible: Object.freeze({ opacity: 1 }),
    exit: Object.freeze({ opacity: 0 }),
  }),
  page: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.standard }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
    exit: Object.freeze({ opacity: 0, y: -MOTION_DISTANCE.subtle }),
  }),
  surface: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.standard }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
    exit: Object.freeze({ opacity: 0 }),
  }),
  dialog: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.panel, scale: 0.99 }),
    visible: Object.freeze({ opacity: 1, y: 0, scale: 1 }),
    exit: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.subtle, scale: 0.995 }),
  }),
  popover: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: -MOTION_DISTANCE.subtle, scale: 0.99 }),
    visible: Object.freeze({ opacity: 1, y: 0, scale: 1 }),
    exit: Object.freeze({ opacity: 0, y: -MOTION_DISTANCE.subtle, scale: 0.99 }),
  }),
  listItem: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.subtle }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
    exit: Object.freeze({ opacity: 0 }),
  }),
  feedback: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: -6 }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
    exit: Object.freeze({ opacity: 0 }),
  }),
  topbar: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: -MOTION_DISTANCE.subtle }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
  }),
  staggerGroup: Object.freeze({
    hidden: Object.freeze({ opacity: 0 }),
    visible: Object.freeze({ opacity: 1 }),
  }),
  staggerItem: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.standard }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
  }),
  metricItem: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.subtle }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
  }),
  interactiveCard: Object.freeze({
    rest: Object.freeze({ y: 0 }),
    hover: Object.freeze({ y: -MOTION_DISTANCE.subtle }),
    tap: Object.freeze({ y: 0, scale: 0.995 }),
  }),
  interactiveSurface: Object.freeze({
    hidden: Object.freeze({ opacity: 0, y: MOTION_DISTANCE.subtle }),
    visible: Object.freeze({ opacity: 1, y: 0 }),
    hover: Object.freeze({ y: -2 }),
    tap: Object.freeze({ y: 0, scale: 0.995 }),
  }),
  directional: Object.freeze({
    rest: Object.freeze({ x: 0 }),
    hover: Object.freeze({ x: MOTION_DISTANCE.subtle }),
  }),
});
