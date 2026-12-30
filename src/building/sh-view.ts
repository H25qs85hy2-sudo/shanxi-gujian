export const pairView = (roof: boolean) =>
  roof
    ? { width: 80, top: 34, bottom: -28, tilt: 0.62, yaw: 0.46 }
    : { width: 80, top: 29, bottom: -11, tilt: 0.17, yaw: 0.27 };
