// 안드로이드 릴리스 빌드를 곧차례 전용 서명 키로 서명하게 하는 설정(expo prebuild 때 build.gradle 에 반영)
// 키 위치·비밀번호는 빌드할 때 환경변수로 받음(NEXTCALL_KEYSTORE, NEXTCALL_KEYSTORE_PASSWORD). 없으면 기본(개발용) 서명
const { withAppBuildGradle } = require("expo/config-plugins");

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (!g.includes("NEXTCALL_KEYSTORE")) {
      g = g.replace(
        /signingConfigs\s*\{\s*debug\s*\{/,
        `signingConfigs {
        release {
            if (System.getenv('NEXTCALL_KEYSTORE')) {
                storeFile file(System.getenv('NEXTCALL_KEYSTORE'))
                storePassword System.getenv('NEXTCALL_KEYSTORE_PASSWORD')
                keyAlias System.getenv('NEXTCALL_KEY_ALIAS') ?: 'nextcall'
                keyPassword System.getenv('NEXTCALL_KEY_PASSWORD') ?: System.getenv('NEXTCALL_KEYSTORE_PASSWORD')
                storeType 'pkcs12'
            }
        }
        debug {`,
      );
      // buildTypes 안의 release 블록에서만 서명 설정을 바꿈
      const bt = g.indexOf("buildTypes");
      const rel = g.indexOf("release {", bt);
      const at = g.indexOf("signingConfig signingConfigs.debug", rel);
      if (bt > 0 && rel > bt && at > rel) {
        g = g.slice(0, at) + "signingConfig System.getenv('NEXTCALL_KEYSTORE') ? signingConfigs.release : signingConfigs.debug" + g.slice(at + "signingConfig signingConfigs.debug".length);
      }
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
