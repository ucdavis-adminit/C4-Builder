// {
//     name: '{{name}}',
//     repo: '',
//     loadSidebar: true,
//     auto2top: true,
//     homepage: 'index.md',
//     plantuml: {
//       skin: 'classic'
//     },
//     stylesheet: ''
//   }

//docsify v5 serves everything from dist/; the legacy lib/ path still exists on the
//v5 package but contains a v4.13.1 compatibility build, so it is deliberately not used.
const DOCSIFY_CDN = '//cdn.jsdelivr.net/npm/docsify@5/dist';

module.exports = (options) => {
    //v5 requires the core theme stylesheet to be linked; add-ons must come after it
    const themeAddon = options.stylesheet ? `\n    <link rel="stylesheet" href="${options.stylesheet}">` : '';

    const searchPlugin = options.supportSearch
        ? `\n    <script src="${DOCSIFY_CDN}/plugins/search.min.js"></script>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <title>${options.name}</title>
    <meta http-equiv="X-UA-Compatible" content="IE=edge,chrome=1" />
    <meta name="description" content="Description">
    <meta name="viewport"
    content="width=device-width, user-scalable=no, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0">
    <link rel="stylesheet" href="${DOCSIFY_CDN}/themes/core.min.css">${themeAddon}
</head>

<body>
    <div id="app"></div>
    <script>
    window.$docsify = ${JSON.stringify(options, null, 2)};
    </script>
    <script src="${DOCSIFY_CDN}/docsify.min.js"></script>
    <script src="//unpkg.com/docsify-plantuml@1/dist/docsify-plantuml.min.js"></script>
    <script src="${DOCSIFY_CDN}/plugins/zoom-image.min.js"></script>${searchPlugin}
</body>

</html>`;
};
