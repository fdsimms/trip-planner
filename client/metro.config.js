const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

// shared/ is the server's too, and lives beside this folder.
const config = getDefaultConfig(__dirname);
config.watchFolders = [path.join(__dirname, "..", "shared")];

module.exports = config;
