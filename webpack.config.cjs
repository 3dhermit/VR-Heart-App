const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const ESLintPlugin = require('eslint-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = {
	mode: 'development',
	entry: {
		index: './src/index.js',
	},
	devServer: {
		static: {
			directory: path.join(__dirname, 'dist'),
		},
		host: '0.0.0.0',
		server: 'https',
		compress: true,
		port: 8081,
		client: {
			overlay: { warnings: false, errors: true },
		},
	},
	output: {
		filename: '[name].bundle.js',
		path: path.resolve(__dirname, 'dist'),
		clean: true,
		// No publicPath. Relative asset URLs keep the lesson working at the Pages root,
		// under /next/, and on the local dev server. An absolute /VR-Heart-App/ path
		// would break the other two.
	},
	plugins: [
		{
			apply(compiler) {
				compiler.hooks.afterEmit.tapPromise('BuildDocs', async () => {
					const { buildDocs } = await import('./tools/build-docs.mjs');
					await buildDocs(path.join(compiler.options.output.path, 'docs'));
				});
			},
		},
		new ESLintPlugin({
			extensions: ['js'],
			eslintPath: require.resolve('eslint'),
			overrideConfigFile: path.resolve(__dirname, './eslint.config.cjs'),
		}),
		new HtmlWebpackPlugin({
			template: './src/index.html',
		}),
		new CopyPlugin({
			patterns: [{ from: 'src/assets', to: 'assets' }],
		}),
	],
	devtool: 'source-map',
};
