// 웹에서는 쓰지 않음
export default {
  setupDataWedge: () => false,
  isAvailable: () => false,
  getDevices: () => ({ scanners: [], dataWedge: false, unsupported: true }),
  addListener: () => ({ remove() {} }),
};
