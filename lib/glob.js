"use strict"

const fastGlob = require("fast-glob")

function sync(pattern, options = {}) {
    const markDirectories = options.mark ?? /[/\\]$/.test(pattern)
    return fastGlob.sync(pattern, {
        ...options,
        onlyFiles: options.onlyFiles ?? false,
        markDirectories,
        unique: options.unique ?? true,
    })
}

module.exports = {
    sync,
}
