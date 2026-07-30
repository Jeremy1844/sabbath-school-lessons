const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const repositoryRoot = path.resolve(__dirname, "..")
const workflowDirectory = path.join(
    repositoryRoot,
    ".github",
    "workflows",
)
const workflowNames = [
    "aggregate-audio.yml",
    "content-contribution.yml",
    "content-verification.yml",
    "deploy-audio.yml",
    "deploy-pdf.yml",
    "deploy-video.yml",
    "deploy.yml",
    "download-video.yml",
    "sync-stage-into-master.yml",
]

test("package metadata pins the supported Node and npm release line", () => {
    const manifest = JSON.parse(fs.readFileSync(
        path.join(repositoryRoot, "package.json"),
        "utf8",
    ))

    assert.equal(manifest.packageManager, "npm@11.16.0")
    assert.deepEqual(manifest.engines, {
        node: ">=24.18.0 <25",
        npm: "11.16.0",
    })
})

test("the public dependency graph has a tracked npm v3 lock", () => {
    const lockPath = path.join(repositoryRoot, "package-lock.json")

    assert.equal(fs.existsSync(lockPath), true, "package-lock.json is absent")
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"))
    const manifest = JSON.parse(fs.readFileSync(
        path.join(repositoryRoot, "package.json"),
        "utf8",
    ))

    assert.equal(lock.lockfileVersion, 3)
    assert.deepEqual(lock.packages[""].dependencies, manifest.dependencies)
})

test("the dependency lock is not ignored", () => {
    const ignore = fs.readFileSync(
        path.join(repositoryRoot, ".gitignore"),
        "utf8",
    )

    assert.doesNotMatch(ignore, /^package-lock\.json\s*$/m)
})

test("the reusable workflow setup verifies the exact runtime", () => {
    const setupPath = path.join(
        repositoryRoot,
        ".github",
        "actions",
        "setup-node",
        "action.yml",
    )

    assert.equal(fs.existsSync(setupPath), true, "setup action is absent")
    const source = fs.readFileSync(setupPath, "utf8")

    assert.match(
        source,
        /uses:\s*actions\/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020/,
    )
    assert.match(source, /node-version:\s*['"]24\.18\.0['"]/)
    assert.match(source, /cache:\s*['"]?npm['"]?/)
    assert.match(source, /test "\$\(node --version\)" = "v24\.18\.0"/)
    assert.match(source, /test "\$\(npm --version\)" = "11\.16\.0"/)
})

for (const workflowName of workflowNames) {
    test(`${workflowName} uses the frozen lessons toolchain`, () => {
        const source = fs.readFileSync(
            path.join(workflowDirectory, workflowName),
            "utf8",
        )
        const installCommands = [...source.matchAll(
            /^\s*-\s+run:\s+(npm (?:ci|install).*)$/gm,
        )].map(match => match[1].trim())

        assert.doesNotMatch(source, /runs-on:\s*ubuntu-latest/)
        assert.doesNotMatch(source, /actions\/setup-node@/)
        assert.match(source, /uses:\s*\.\/\.github\/actions\/setup-node/)
        assert.ok(installCommands.length > 0, "no dependency install found")
        for (const command of installCommands) {
            assert.ok(
                command
                    === "npm ci --omit=optional --ignore-scripts --no-audit --no-fund"
                || command
                    === "npm install --omit=optional --no-save --package-lock=false @Adventech/bible-tools",
                `mutable dependency command: ${command}`,
            )
        }
        assert.match(
            source,
            /npm ci --omit=optional --ignore-scripts --no-audit --no-fund/,
        )
        assert.doesNotMatch(source, /rm package-lock\.json/)
    })
}
