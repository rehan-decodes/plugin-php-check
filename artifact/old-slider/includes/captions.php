<?php
/**
 * Captions for the slides.
 */

/** Reads the captions of one slider, one per slide. */
function old_slider_captions( $slider_id ) {
	$captions = get_post_meta( $slider_id, '_old_slider_captions', true );

	return is_array( $captions ) ? $captions : array();
}

/** Saves the captions, without empty ones. */
function old_slider_save_captions( $slider_id, $captions ) {
	$clean = array();

	foreach ( $captions as $caption ) {
		$caption = sanitize_text_field( $caption );

		if ( '' !== $caption ) {
			$clean[] = $caption;
		}
	}

	update_post_meta( $slider_id, '_old_slider_captions', $clean );
}

/** Takes captions from an old CSV file. Those files are not in UTF-8. */
function old_slider_import_captions( $path ) {
	$captions = array();

	foreach ( file( $path ) as $line ) {
		$captions[] = old_slider_caption( $line );
	}

	return $captions;
}

/**
 * Turns one line of an old file into a caption.
 * Old files use the ISO-8859-1 character set.
 */
function old_slider_caption( $text ) {
	$text = trim( $text );

	$text = utf8_encode( $text );

	return $text;
}
