import figlet from 'figlet';
//v15 dropped the default export that v2 provided
import { program } from 'commander';
import chalk from 'chalk';
import fs from 'node:fs';
import path from 'node:path';

import Configstore from 'configstore';

import cmdHelp from './cli.help.js';
import cmdNewProject from './cli.new.js';
import cmdList from './cli.list.js';
import cmdSite from './cli.site.js';
import cmdCollect from './cli.collect.js';
import { build } from './build.js';
import watch from 'node-watch';

import { clearConsole, DOCSIFY_V5_THEME_ADDONS } from './utils.js';

//read rather than imported: a json import attribute would tie this to the
//`with { type: 'json' }` syntax for the sake of one version string
const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

//supportSearch used to be collected as free text, so 'false' can arrive as a string
const toBoolean = (value) => (typeof value === 'string' ? value.trim().toLowerCase() !== 'false' : !!value);

//docsify v4 theme stylesheets moved in v5; rewrite the ones we know so existing projects keep working
const migrateWebTheme = (conf) => {
    const theme = conf.get('webTheme');
    if (!theme || !/docsify(@\d+)?\/lib\/themes\//.test(theme)) return;

    const name = path.parse(theme.split('?')[0]).name.replace(/\.min$/, '');
    const replacement = DOCSIFY_V5_THEME_ADDONS[name] || '';
    conf.set('webTheme', replacement);

    console.log(chalk.yellow(`\nthe configured docsify theme is a v4 stylesheet:\n  ${theme}`));
    console.log(
        chalk.yellow(`it was updated to ${replacement ? replacement : 'the v5 core theme (no add-on)'}\n`)
    );
};

const intro = () => {
    console.log(chalk.blue(figlet.textSync('c4builder')));
    console.log(chalk.gray('Blow up your software documentation writing skills'));
};

const getOptions = (conf) => {
    return {
        PLANTUML_VERSION: conf.get('plantumlVersion'),
        GENERATE_MD: conf.get('generateMD'),
        GENERATE_PDF: conf.get('generatePDF'),
        GENERATE_WEBSITE: conf.get('generateWEB'),
        GENERATE_COMPLETE_MD_FILE: conf.get('generateCompleteMD'),
        GENERATE_COMPLETE_PDF_FILE: conf.get('generateCompletePDF'),
        GENERATE_LOCAL_IMAGES: conf.get('generateLocalImages'),
        EMBED_DIAGRAM: conf.get('embedDiagram'),
        ROOT_FOLDER: conf.get('rootFolder'),
        DIST_FOLDER: conf.get('distFolder'),
        PROJECT_NAME: conf.get('projectName'),
        REPO_NAME: conf.get('repoUrl'),
        HOMEPAGE_NAME: conf.get('homepageName'),
        WEB_THEME: conf.get('webTheme'),
        DOCSIFY_TEMPLATE: conf.get('docsifyTemplate'),
        INCLUDE_NAVIGATION: conf.get('includeNavigation'),
        INCLUDE_BREADCRUMBS: conf.get('includeBreadcrumbs'),
        INCLUDE_TABLE_OF_CONTENTS: conf.get('includeTableOfContents'),
        INCLUDE_LINK_TO_DIAGRAM: conf.get('includeLinkToDiagram'),
        PDF_CSS: conf.get('pdfCss') || path.join(import.meta.dirname, 'pdf.css'),
        DIAGRAMS_ON_TOP: conf.get('diagramsOnTop'),
        CHARSET: conf.get('charset'),
        WEB_PORT: conf.get('webPort'),
        HAS_RUN: conf.get('hasRun'),
        PLANTUML_SERVER_URL: conf.get('plantumlServerUrl'),
        DIAGRAM_FORMAT: conf.get('diagramFormat'),
        MD_FILE_NAME: 'README',
        WEB_FILE_NAME: 'HOME',
        SUPPORT_SEARCH: toBoolean(conf.get('supportSearch')),
        EXCLUDE_OTHER_FILES: conf.get('excludeOtherFiles')
    };
};

//the cli surface predates commander's subcommand api: `new`, `config`, `list`, `reset`, `site` and
//`docs` are bare words, which commander v2 accepted as dashless "options" and exposed as
//program.new, program.config and so on. v3+ rejects any flag without a leading dash, so they are
//read as positional arguments instead. That keeps every existing invocation working byte for byte,
//including options placed before or after the word, and several words in one command line.
const SUBCOMMANDS = ['new', 'config', 'list', 'reset', 'site', 'docs'];

const SUBCOMMAND_HELP = [
    '',
    'Commands:',
    '  new      create a new project from template',
    '  config   change configuration for the current directory',
    '  list     display the current configuration',
    '  reset    clear all configuration',
    '  site     serve the generated site',
    '  docs     a brief explanation for the available configuration options'
].join('\n');

//resolves argv into the plain flags object the rest of the cli consumes. Nothing outside this
//function touches commander, so the option parser can change again without a ripple.
const parseArgs = (argv) => {
    program
        .name('c4builder')
        .version(pkg.version)
        .argument('[commands...]', SUBCOMMANDS.join(' | '))
        .option('-w, --watch', 'watch for changes and rebuild')
        //commander passes (value, previous) to a coercion fn, so parseInt cannot be used bare:
        //a repeated -p would feed the previous value in as the radix
        .option('-p, --port <n>', 'port used for serving the generated site', (value) =>
            parseInt(value, 10)
        )
        .addHelpText('after', SUBCOMMAND_HELP)
        .parse(argv);

    const opts = program.opts();
    const words = new Set(program.args);

    const flags = { watch: !!opts.watch, port: opts.port };
    for (const name of SUBCOMMANDS) flags[name] = words.has(name);
    return flags;
};

export default async () => {
    const flags = parseArgs(process.argv);

    let conf = { get: () => {} };
    if (!flags.new)
        conf = new Configstore(
            process.cwd().split(path.sep).splice(1).join('_'),
            {},
            { configPath: path.join(process.cwd(), '.c4builder') }
        );

    if (flags.docs) return cmdHelp();

    if (!flags.new) migrateWebTheme(conf);

    //initial options
    let options = getOptions(conf);

    if (flags.new || flags.config || !options.HAS_RUN) clearConsole();

    intro();

    if (!options.HAS_RUN && !flags.new) {
        console.log(
            `\nif you created the project using the 'c4model new' command you can just press enter and go with the default options to get a basic idea of how it works.\n`
        );
        console.log(`you can always change the configuration by running > c4builder config\n`);
    }

    if (flags.new) return cmdNewProject();
    if (flags.list) return cmdList(options);

    if (flags.reset) {
        conf.clear();
        console.log(`configuration was reset`);
        return;
    }

    await cmdCollect(options, conf, flags);
    if (!flags.config) {
        conf.set('hasRun', true);

        let isBuilding = false;
        let attemptedWatchBuild = false;
        //get options after wizard
        options = getOptions(conf);
        if (flags.watch) {
            watch(options.ROOT_FOLDER, { recursive: true }, async (evt, name) => {
                // clearConsole();
                // intro();
                console.log(chalk.gray(`\n${name} changed. Rebuilding...`));
                if (isBuilding) {
                    attemptedWatchBuild = true;
                    if (
                        options.GENERATE_PDF ||
                        options.GENERATE_COMPLETE_PDF_FILE ||
                        options.GENERATE_LOCAL_IMAGES
                    )
                        console.log(
                            chalk.bold(
                                chalk.yellow(
                                    'Build already in progress, consider disabling pdf or local image generation '
                                )
                            )
                        );

                    return;
                }

                isBuilding = true;
                await build(options, conf);
                while (attemptedWatchBuild) {
                    attemptedWatchBuild = false;
                    await build(options);
                }
                isBuilding = false;
            });
        }

        isBuilding = true;
        await build(options, conf);
        isBuilding = false;

        if (flags.site) return await cmdSite(options, flags);

        if (options.GENERATE_WEBSITE && !flags.watch) {
            console.log(chalk.gray('\nto view the generated website run'));
            console.log(`> c4builder site`);
        }
    }
};
