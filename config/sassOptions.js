'use strict';

/**
 * Options for every Sass compile of the app build (`sass-loader`).
 *
 * `charset: false`: in compressed mode Sass puts a byte-order mark in front
 * of any output that holds a non-ASCII character (an em dash in a
 * `/*! text-size: fixed-box — … *\/` comment is enough). The build joins
 * many files into one CSS chunk, so the mark lands mid-file and turns the
 * next selector into `﻿.composerToolbar`, which matches nothing. The
 * chunks are served as UTF-8 already; they need neither the mark nor
 * `@charset`.
 */
module.exports = {
	sassOptions: { charset: false }
};
