"use strict"

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const repositoryRoot = path.resolve(__dirname, "..")
const manifest = require("../package.json")

test("production dependencies use the reviewed runtime boundary", () => {
    const expected = {
        axios: "1.19.0",
        "fast-xml-parser": "5.10.1",
        "firebase-admin": "12.7.0",
        "fast-glob": "3.3.3",
        "js-yaml": "4.3.0",
        marked: "0.8.2",
    }

    for (const [name, version] of Object.entries(expected)) {
        assert.equal(manifest.dependencies[name], version, name)
    }
    for (const removed of [
        "@actions/core",
        "@firebase/database-compat",
        "danger",
        "glob",
        "markdownlint",
        "meta-marked",
    ]) {
        assert.equal(manifest.dependencies[removed], undefined, removed)
    }
    assert.equal(manifest.overrides.minimist, "1.2.8")
    assert.equal(manifest.overrides.uuid, "11.1.1")
    assert.equal(
        manifest.scripts["audit:prod"],
        "node scripts/audit-production.cjs",
    )
})

test("the committed lock contains the reviewed public graph", () => {
    const lockPath = path.join(repositoryRoot, "package-lock.json")
    assert.equal(fs.existsSync(lockPath), true, "package-lock.json is required")
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"))
    const expected = {
        axios: "1.19.0",
        "fast-xml-parser": "5.10.1",
        "firebase-admin": "12.7.0",
        "fast-glob": "3.3.3",
        "js-yaml": "4.3.0",
        marked: "0.8.2",
        minimist: "1.2.8",
        uuid: "11.1.1",
    }

    assert.equal(lock.lockfileVersion, 3)
    for (const [name, version] of Object.entries(expected)) {
        assert.equal(
            lock.packages[`node_modules/${name}`]?.version,
            version,
            name,
        )
    }
    for (const removed of [
        "@actions/core",
        "danger",
        "glob",
        "markdownlint",
        "meta-marked",
    ]) {
        assert.equal(lock.packages[`node_modules/${removed}`], undefined, removed)
    }
})

test("entry points use the compatibility boundaries", () => {
    const globFiles = [
        "deploy-audio.js",
        "deploy-pdf.js",
        "deploy-video.js",
        "deploy.js",
        "port-to-v3.js",
        "verify.js",
        "runners/content-aggregator/index.js",
        "runners/content-aggregator/video.js",
        "runners/content-contribution.js",
        "runners/content-downloader/download-audio.js",
    ]
    const firebaseFiles = [
        "deploy-audio.js",
        "deploy-pdf.js",
        "deploy-video.js",
        "deploy.js",
    ]
    const markedFiles = [
        "deploy-audio.js",
        "deploy-video.js",
        "deploy.js",
        "verify.js",
    ]

    for (const file of globFiles) {
        const source = fs.readFileSync(path.join(repositoryRoot, file), "utf8")
        assert.doesNotMatch(source, /require\(["']glob["']\)/, file)
        assert.match(source, /require\(["'][^"']*lib\/glob["']\)/, file)
    }
    for (const file of firebaseFiles) {
        const source = fs.readFileSync(path.join(repositoryRoot, file), "utf8")
        assert.doesNotMatch(source, /require\(["']firebase-admin["']\)/, file)
        assert.match(source, /require\(["'][^"']*lib\/firebase-admin["']\)/, file)
    }
    for (const file of markedFiles) {
        const source = fs.readFileSync(path.join(repositoryRoot, file), "utf8")
        assert.doesNotMatch(source, /require\(["']meta-marked["']\)/, file)
        assert.match(source, /require\(["'][^"']*lib\/meta-marked["']\)/, file)
    }

    const verifier = fs.readFileSync(
        path.join(repositoryRoot, "verify.js"),
        "utf8",
    )
    assert.doesNotMatch(verifier, /require\(["']@actions\/core["']\)/)
    assert.match(verifier, /require\(["']\.\/lib\/actions-core["']\)/)
})
