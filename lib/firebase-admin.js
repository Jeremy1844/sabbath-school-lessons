"use strict"

const {
    SDK_VERSION,
    applicationDefault,
    cert,
    deleteApp,
    getApp,
    getApps,
    initializeApp,
    refreshToken,
} = require("firebase-admin/app")
const {
    ServerValue,
    enableLogging,
    getDatabase,
} = require("firebase-admin/database")

function database(app) {
    return getDatabase(app)
}
database.ServerValue = ServerValue
database.enableLogging = enableLogging

function app(name) {
    const target = name === undefined ? getApp() : getApp(name)

    return new Proxy(target, {
        get(object, property, receiver) {
            if (property === "delete") {
                return () => deleteApp(target)
            }

            return Reflect.get(object, property, receiver)
        },
    })
}

const legacyFirebase = {
    SDK_VERSION,
    initializeApp,
    credential: {
        applicationDefault,
        cert,
        refreshToken,
    },
    database,
    app,
}

Object.defineProperty(legacyFirebase, "apps", {
    enumerable: true,
    get() {
        return getApps()
    },
})

module.exports = legacyFirebase
