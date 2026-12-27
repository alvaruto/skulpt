// Signs Android release builds with our own upload key instead of the debug keystore.
//
// `expo prebuild --clean` regenerates android/, so the change lives here. The key comes from
// these Gradle properties (or the env vars ORG_GRADLE_PROJECT_<name>, as in CI):
//   SKULPT_UPLOAD_STORE_FILE, SKULPT_UPLOAD_STORE_PASSWORD,
//   SKULPT_UPLOAD_KEY_ALIAS, SKULPT_UPLOAD_KEY_PASSWORD
// Without them a release build stops with an error, so a debug-signed APK never ships.
// Debug builds are unchanged.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// skulpt: release signing';

const RELEASE_SIGNING_CONFIG = `
        release {
            ${MARKER}
            if (findProperty('SKULPT_UPLOAD_STORE_FILE')) {
                storeFile file(findProperty('SKULPT_UPLOAD_STORE_FILE'))
                storePassword findProperty('SKULPT_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('SKULPT_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('SKULPT_UPLOAD_KEY_PASSWORD')
            }
        }`;

const RELEASE_GUARD = `
${MARKER} guard
gradle.taskGraph.whenReady { graph ->
    def buildsRelease = graph.allTasks.any { it.project == project && it.name ==~ /(package|bundle)Release/ }
    if (buildsRelease && !findProperty('SKULPT_UPLOAD_STORE_FILE')) {
        throw new GradleException(
            "Release builds need the upload key: set SKULPT_UPLOAD_STORE_FILE, SKULPT_UPLOAD_STORE_PASSWORD, " +
            "SKULPT_UPLOAD_KEY_ALIAS and SKULPT_UPLOAD_KEY_PASSWORD (see README, 'Build a release APK')."
        )
    }
}
`;

function replaceOnce(source, pattern, replacement, what) {
    if (!pattern.test(source)) {
        throw new Error(`with-release-signing: could not find ${what} in android/app/build.gradle`);
    }
    return source.replace(pattern, replacement);
}

module.exports = function withReleaseSigning(config) {
    return withAppBuildGradle(config, (config) => {
        let gradle = config.modResults.contents;
        if (gradle.includes(MARKER)) return config;

        // Add a release signing config after the debug one.
        gradle = replaceOnce(
            gradle,
            /(signingConfigs \{\s*debug \{[^}]*\})/,
            (debugConfig) => debugConfig + RELEASE_SIGNING_CONFIG,
            'the debug signing config',
        );

        // Point the release build type at it (the line after the template's comments).
        gradle = replaceOnce(
            gradle,
            /(release \{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig signingConfigs\.debug/,
            '$1signingConfig signingConfigs.release',
            'the release build type',
        );

        config.modResults.contents = gradle + RELEASE_GUARD;
        return config;
    });
};
