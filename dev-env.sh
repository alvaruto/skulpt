# Android development settings for this terminal only.
# Use it with:  source dev-env.sh

export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"

# Turn off Expo's command-line usage telemetry.
export EXPO_NO_TELEMETRY=1
