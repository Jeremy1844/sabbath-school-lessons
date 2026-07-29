"use strict"

function escapeCommandData(value) {
    return String(value)
        .replace(/%/g, "%25")
        .replace(/\r/g, "%0D")
        .replace(/\n/g, "%0A")
}

function setFailed(message) {
    const rendered = message instanceof Error ? message.message : message
    process.stderr.write(`::error::${escapeCommandData(rendered)}\n`)
    process.exitCode = 1
}

module.exports = {
    setFailed,
}
