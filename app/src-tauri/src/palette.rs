//! HI-owned colour quantisation for DS-14.
//!
//! The `image` crate only decodes the raster file into pixels. The deterministic
//! median-cut quantiser below is original HI code: it histograms the visible
//! pixels, splits the colour cube at population-weighted medians until the
//! requested swatch count is reached, and averages each cube.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const MIN_SWATCHES: usize = 5;
pub const MAX_SWATCHES: usize = 10;
pub const DEFAULT_SWATCHES: usize = 8;

/// Images larger than this are box-filtered down before sampling so the work
/// stays bounded and deterministic on large photographs.
const SAMPLE_EDGE: u32 = 256;

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PaletteExtractRequest {
    pub workspace: String,
    pub path: String,
    #[serde(default)]
    pub swatches: Option<u32>,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PaletteExtractResponse {
    pub colors: Vec<String>,
    pub swatches: u32,
    pub sampled_pixels: u64,
    pub transparent_pixels: u64,
    pub image_width: u32,
    pub image_height: u32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct HistogramCell {
    r: u64,
    g: u64,
    b: u64,
    count: u64,
}

#[derive(Clone, Debug)]
struct Entry {
    r: f64,
    g: f64,
    b: f64,
    count: u64,
}

struct Cube {
    entries: Vec<Entry>,
}

impl Cube {
    fn count(&self) -> u64 {
        self.entries.iter().map(|entry| entry.count).sum()
    }

    fn ranges(&self) -> [f64; 3] {
        let mut min = [f64::MAX; 3];
        let mut max = [f64::MIN; 3];
        for entry in &self.entries {
            let channels = [entry.r, entry.g, entry.b];
            for (index, value) in channels.into_iter().enumerate() {
                if value < min[index] {
                    min[index] = value;
                }
                if value > max[index] {
                    max[index] = value;
                }
            }
        }
        [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
    }

    /// The widest channel and its range. Ties prefer red, then green, then blue.
    fn longest(&self) -> (usize, f64) {
        let ranges = self.ranges();
        let mut channel = 0;
        for index in 1..3 {
            if ranges[index] > ranges[channel] {
                channel = index;
            }
        }
        (channel, ranges[channel])
    }

    fn average(&self) -> (u8, u8, u8) {
        let total = self.count().max(1) as f64;
        let sum = |component: fn(&Entry) -> f64| -> f64 {
            self.entries.iter().map(|entry| component(entry) * entry.count as f64).sum::<f64>()
        };
        let r = (sum(|e| e.r) / total).round().clamp(0.0, 255.0) as u8;
        let g = (sum(|e| e.g) / total).round().clamp(0.0, 255.0) as u8;
        let b = (sum(|e| e.b) / total).round().clamp(0.0, 255.0) as u8;
        (r, g, b)
    }
}

pub struct Quantized {
    pub colors: Vec<String>,
    pub sampled_pixels: u64,
    pub transparent_pixels: u64,
}

fn hex(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

/// Quantise RGBA pixels into between one and `swatches` representative colours.
///
/// Pixels are skipped when their alpha is below 16 (effectively invisible) and
/// counted in `transparent_pixels`; every other pixel contributes its colour.
pub fn quantize_rgba(rgba: &[u8], swatches: usize) -> Result<Quantized, String> {
    let target = swatches.clamp(MIN_SWATCHES, MAX_SWATCHES);
    let mut histogram: BTreeMap<u32, HistogramCell> = BTreeMap::new();
    let mut sampled_pixels = 0u64;
    let mut transparent_pixels = 0u64;
    for chunk in rgba.chunks_exact(4) {
        let (r, g, b, a) = (chunk[0], chunk[1], chunk[2], chunk[3]);
        if a < 16 {
            transparent_pixels += 1;
            continue;
        }
        sampled_pixels += 1;
        let key = ((r as u32 >> 3) << 10) | ((g as u32 >> 3) << 5) | (b as u32 >> 3);
        let cell = histogram.entry(key).or_insert(HistogramCell {
            r: 0,
            g: 0,
            b: 0,
            count: 0,
        });
        cell.r += r as u64;
        cell.g += g as u64;
        cell.b += b as u64;
        cell.count += 1;
    }
    if sampled_pixels == 0 {
        return Err("The image has no visible pixels to sample.".to_string());
    }

    let entries: Vec<Entry> = histogram
        .values()
        .map(|cell| Entry {
            r: cell.r as f64 / cell.count as f64,
            g: cell.g as f64 / cell.count as f64,
            b: cell.b as f64 / cell.count as f64,
            count: cell.count,
        })
        .collect();

    let mut cubes = vec![Cube { entries }];
    while cubes.len() < target {
        let mut best: Option<(usize, f64)> = None;
        for (index, cube) in cubes.iter().enumerate() {
            if cube.entries.len() < 2 {
                continue;
            }
            let (_, range) = cube.longest();
            if range <= 0.0 {
                continue;
            }
            let score = range * (cube.count() as f64).sqrt();
            if best.is_none_or(|(_, current)| score > current) {
                best = Some((index, score));
            }
        }
        let Some((chosen, _)) = best else {
            break;
        };
        let cube = cubes.remove(chosen);
        let (channel, _) = cube.longest();
        let mut entries = cube.entries;
        entries.sort_by(|a, b| {
            let key = |entry: &Entry| match channel {
                0 => (entry.r, entry.g, entry.b),
                1 => (entry.g, entry.r, entry.b),
                _ => (entry.b, entry.r, entry.g),
            };
            key(a)
                .partial_cmp(&key(b))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let total: u64 = entries.iter().map(|entry| entry.count).sum();
        let mut running = 0u64;
        let mut cut = entries.len() - 1;
        for (index, entry) in entries.iter().enumerate() {
            running += entry.count;
            if running * 2 >= total {
                cut = (index + 1).clamp(1, entries.len() - 1);
                break;
            }
        }
        let right = entries.split_off(cut);
        cubes.push(Cube { entries });
        cubes.push(Cube { entries: right });
    }

    let mut palette: Vec<(String, u64)> = cubes
        .iter()
        .map(|cube| {
            let (r, g, b) = cube.average();
            (hex(r, g, b), cube.count())
        })
        .collect();
    palette.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    palette.dedup_by(|a, b| a.0 == b.0);
    Ok(Quantized {
        colors: palette.into_iter().map(|(color, _)| color).collect(),
        sampled_pixels,
        transparent_pixels,
    })
}

/// Decode an image and extract its dominant colours.
pub fn extract_palette(bytes: &[u8], requested: usize) -> Result<PaletteExtractResponse, String> {
    let image = image::load_from_memory(bytes)
        .map_err(|error| format!("The image could not be decoded: {error}"))?;
    let (image_width, image_height) = (image.width(), image.height());
    if image_width == 0 || image_height == 0 {
        return Err("The image has no pixels.".to_string());
    }
    let reduced = if image_width > SAMPLE_EDGE || image_height > SAMPLE_EDGE {
        image.resize(SAMPLE_EDGE, SAMPLE_EDGE, image::imageops::FilterType::Triangle)
    } else {
        image
    };
    let rgba = reduced.to_rgba8();
    let quantized = quantize_rgba(rgba.as_raw(), requested)?;
    Ok(PaletteExtractResponse {
        swatches: quantized.colors.len() as u32,
        colors: quantized.colors,
        sampled_pixels: quantized.sampled_pixels,
        transparent_pixels: quantized.transparent_pixels,
        image_width,
        image_height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn solid(width: u32, height: u32, rgba: [u8; 4]) -> Vec<u8> {
        let mut pixels = Vec::with_capacity((width * height * 4) as usize);
        for _ in 0..width * height {
            pixels.extend_from_slice(&rgba);
        }
        pixels
    }

    #[test]
    fn quantises_a_gradient_into_the_requested_number_of_swatches() {
        let width = 64u32;
        let mut pixels = Vec::new();
        for x in 0..width {
            for _ in 0..8 {
                pixels.extend_from_slice(&[(x * 4) as u8, (255 - x * 4) as u8, 128, 255]);
            }
        }
        let first = quantize_rgba(&pixels, 8).expect("gradient quantises");
        assert_eq!(first.colors.len(), 8);
        for color in &first.colors {
            assert_eq!(color.len(), 7);
            assert!(color.starts_with('#'));
            assert!(color[1..].chars().all(|c| c.is_ascii_hexdigit()));
        }
        let second = quantize_rgba(&pixels, 8).expect("gradient quantises again");
        assert_eq!(first.colors, second.colors, "quantisation must be deterministic");
        assert_eq!(first.sampled_pixels, (width * 8) as u64);
    }

    #[test]
    fn skips_transparent_pixels_and_reports_them() {
        let mut pixels = Vec::new();
        for index in 0..100u32 {
            if index % 2 == 0 {
                pixels.extend_from_slice(&[0, 0, 0, 0]);
            } else {
                pixels.extend_from_slice(&[255, 0, 0, 255]);
            }
        }
        let quantized = quantize_rgba(&pixels, 8).expect("transparent image quantises");
        assert_eq!(quantized.transparent_pixels, 50);
        assert_eq!(quantized.sampled_pixels, 50);
        assert_eq!(quantized.colors, vec!["#ff0000".to_string()]);
    }

    #[test]
    fn returns_fewer_swatches_when_the_image_has_fewer_colours() {
        let mut pixels = solid(10, 10, [0, 0, 255, 255]);
        pixels.extend(solid(10, 10, [0, 255, 0, 255]));
        let quantized = quantize_rgba(&pixels, 10).expect("two-colour image quantises");
        assert_eq!(quantized.colors.len(), 2);
    }

    #[test]
    fn clamps_the_swatch_count_between_five_and_ten() {
        let mut pixels = Vec::new();
        for step in 0..40u32 {
            for _ in 0..4 {
                pixels.extend_from_slice(&[(step * 6) as u8, (step * 3) as u8, (255 - step * 6) as u8, 255]);
            }
        }
        assert_eq!(quantize_rgba(&pixels, 1).expect("quantises").colors.len(), 5);
        assert_eq!(quantize_rgba(&pixels, 99).expect("quantises").colors.len(), 10);
    }

    #[test]
    fn rejects_images_with_no_visible_pixels() {
        assert!(quantize_rgba(&[], 8).is_err());
        let transparent = solid(4, 4, [10, 20, 30, 0]);
        assert!(quantize_rgba(&transparent, 8).is_err());
    }

    #[test]
    fn decodes_a_real_png_and_extracts_a_palette() {
        let mut buffer = Cursor::new(Vec::new());
        let mut image = image::RgbaImage::new(64, 32);
        for (x, _y, pixel) in image.enumerate_pixels_mut() {
            *pixel = image::Rgba([(x * 4) as u8, 200, 40, 255]);
        }
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut buffer, image::ImageFormat::Png)
            .expect("PNG encodes");
        let response = extract_palette(buffer.get_ref(), 8).expect("palette extracts");
        assert_eq!(response.image_width, 64);
        assert_eq!(response.image_height, 32);
        assert!(response.colors.len() >= 5 && response.colors.len() <= 10);
        assert_eq!(response.swatches as usize, response.colors.len());
    }

    #[test]
    fn decodes_a_real_jpeg_and_extracts_five_or_more_swatches() {
        let mut image = image::RgbImage::new(96, 48);
        for (x, _y, pixel) in image.enumerate_pixels_mut() {
            *pixel = image::Rgb([(x * 2) as u8, 40, 180]);
        }
        let mut buffer = Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(image)
            .write_to(&mut buffer, image::ImageFormat::Jpeg)
            .expect("JPEG encodes");
        let response = extract_palette(buffer.get_ref(), 8).expect("palette extracts");
        assert_eq!(response.image_width, 96);
        assert!(
            response.colors.len() >= 5,
            "expected 5+ swatches, got {:?}",
            response.colors
        );
        for color in &response.colors {
            assert_eq!(color.len(), 7);
            assert!(color.starts_with('#'));
        }
    }
}
