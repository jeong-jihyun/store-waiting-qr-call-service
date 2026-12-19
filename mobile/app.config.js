// app.json 을 기본으로, 깃 액션 빌드 번호를 앱 버전 번호로 넣는다(설치 파일을 새로 받으면 업데이트로 인식)
const base = require("./app.json").expo;
const build = Number(process.env.BUILD_NUMBER || 1);
module.exports = {
  expo: {
    ...base,
    version: `1.0.${build}`,
    android: { ...base.android, versionCode: build },
    ios: { ...base.ios, buildNumber: String(build) },
  },
};
