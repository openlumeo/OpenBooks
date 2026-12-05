use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;

const MAX_WINDOW: usize = 512;
const MAX_PAGES: usize = 60;
const MAX_WORDS_PER_PAGE: usize = 20_000;
const NOT_MONEY: i32 = 5;

#[derive(Clone)]
pub(crate) struct Word {
    pub text: String,
    pub page: usize,
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
    pub pw: f64,
    pub ph: f64,
}

impl<'py> FromPyObject<'py> for Word {
    fn extract_bound(obj: &Bound<'py, PyAny>) -> PyResult<Self> {
        Ok(Self {
            text: obj.getattr("text")?.extract()?,
            page: obj.getattr("page")?.extract()?,
            x0: obj.getattr("x0")?.extract()?,
            y0: obj.getattr("y0")?.extract()?,
            x1: obj.getattr("x1")?.extract()?,
            y1: obj.getattr("y1")?.extract()?,
            pw: obj.getattr("pw")?.extract()?,
            ph: obj.getattr("ph")?.extract()?,
        })
    }
}

pub(crate) struct Window {
    pub words: Vec<usize>,
    pub word_ids: Vec<i64>,
    pub shape_ids: Vec<i64>,
    pub boxes: Vec<[i64; 4]>,
    pub row_features: Vec<[i64; 2]>,
    pub header_ids: Vec<[i64; 3]>,
}

pub(crate) fn windows(words: &[Word]) -> PyResult<Vec<Window>> {
    let mut by_page = std::collections::BTreeMap::<usize, Vec<usize>>::new();
    for (i, word) in words.iter().enumerate() {
        if ![word.x0, word.y0, word.x1, word.y1, word.pw, word.ph]
            .iter()
            .all(|v| v.is_finite())
            || word.pw <= 0.0
            || word.ph <= 0.0
            || word.x0 > word.x1
            || word.y0 > word.y1
        {
            return Err(PyValueError::new_err("invalid positioned word geometry"));
        }
        by_page.entry(word.page).or_default().push(i);
    }
    if by_page.len() > MAX_PAGES || by_page.values().any(|page| page.len() > MAX_WORDS_PER_PAGE) {
        return Err(PyValueError::new_err(
            "positioned words exceed document limits",
        ));
    }

    let mut result = Vec::new();
    for indexes in by_page.values_mut() {
        indexes.sort_by(|&a, &b| {
            (words[a].cy() / 4.0)
                .round_ties_even()
                .total_cmp(&(words[b].cy() / 4.0).round_ties_even())
                .then_with(|| words[a].x0.total_cmp(&words[b].x0))
        });
        for chunk in indexes.chunks(MAX_WINDOW) {
            result.push(encode(words, chunk)?);
        }
    }
    Ok(result)
}

impl Word {
    fn cy(&self) -> f64 {
        (self.y0 + self.y1) / 2.0
    }
}

fn encode(words: &[Word], indexes: &[usize]) -> PyResult<Window> {
    let mut boxes = Vec::with_capacity(indexes.len());
    let mut word_ids = Vec::with_capacity(indexes.len());
    let mut shape_ids = Vec::with_capacity(indexes.len());
    let mut money = Vec::with_capacity(indexes.len());
    for &i in indexes {
        let w = &words[i];
        boxes.push([
            scale(w.x0, w.pw)?,
            scale(w.y0, w.ph)?,
            scale(w.x1, w.pw)?,
            scale(w.y1, w.ph)?,
        ]);
        word_ids.push(hash_word(&w.text));
        shape_ids.push(hash_shape(&w.text));
        money.push(is_money(&w.text));
    }
    let row_features = row_features(&boxes, &money);
    let header_ids = column_heads(&boxes, &word_ids, &money);
    Ok(Window {
        words: indexes.to_vec(),
        word_ids,
        shape_ids,
        boxes,
        row_features,
        header_ids,
    })
}

fn scale(value: f64, dimension: f64) -> PyResult<i64> {
    let scaled = (value * 1000.0 / dimension).trunc().clamp(0.0, 1000.0);
    if !scaled.is_finite() {
        return Err(PyValueError::new_err("invalid normalized box"));
    }
    Ok(scaled as i64)
}

fn hash_word(text: &str) -> i64 {
    let lower = text.to_lowercase();
    (crc32(lower.as_bytes()) % 16_382 + 2) as i64
}

fn hash_shape(text: &str) -> i64 {
    let chars: Vec<char> = text.chars().collect();
    let mut shape = String::new();
    let mut previous = None;
    for ch in &chars {
        let mapped = if is_python_digit(*ch) {
            'd'
        } else if ch.is_uppercase() {
            'A'
        } else if ch.is_alphabetic() {
            'a'
        } else {
            *ch
        };
        if previous != Some(mapped) {
            shape.push(mapped);
        }
        previous = Some(mapped);
    }
    shape.push_str(&chars.len().min(12).to_string());
    (crc32(shape.as_bytes()) % 511 + 1) as i64
}

// shortcut: Unicode 15.1, regenerate when the supported Python Unicode database changes.
fn is_python_digit(ch: char) -> bool {
    is_python_decimal(ch)
        || matches!(ch as u32,
            0x00B2..=0x00B3 | 0x00B9 | 0x1369..=0x1371 | 0x19DA | 0x2070 | 0x2074..=0x2079 |
            0x2080..=0x2089 | 0x2460..=0x2468 | 0x2474..=0x247C | 0x2488..=0x2490 | 0x24EA |
            0x24F5..=0x24FD | 0x24FF | 0x2776..=0x277E | 0x2780..=0x2788 | 0x278A..=0x2792 |
            0x10A40..=0x10A43 | 0x10E60..=0x10E68 | 0x11052..=0x1105A | 0x1F100..=0x1F10A)
}

fn is_python_decimal(ch: char) -> bool {
    matches!(ch as u32,
        0x0030..=0x0039 | 0x0660..=0x0669 | 0x06F0..=0x06F9 | 0x07C0..=0x07C9 |
        0x0966..=0x096F | 0x09E6..=0x09EF | 0x0A66..=0x0A6F | 0x0AE6..=0x0AEF |
        0x0B66..=0x0B6F | 0x0BE6..=0x0BEF | 0x0C66..=0x0C6F | 0x0CE6..=0x0CEF |
        0x0D66..=0x0D6F | 0x0DE6..=0x0DEF | 0x0E50..=0x0E59 | 0x0ED0..=0x0ED9 |
        0x0F20..=0x0F29 | 0x1040..=0x1049 | 0x1090..=0x1099 | 0x17E0..=0x17E9 |
        0x1810..=0x1819 | 0x1946..=0x194F | 0x19D0..=0x19D9 | 0x1A80..=0x1A89 |
        0x1A90..=0x1A99 | 0x1B50..=0x1B59 | 0x1BB0..=0x1BB9 | 0x1C40..=0x1C49 |
        0x1C50..=0x1C59 | 0xA620..=0xA629 | 0xA8D0..=0xA8D9 | 0xA900..=0xA909 |
        0xA9D0..=0xA9D9 | 0xA9F0..=0xA9F9 | 0xAA50..=0xAA59 | 0xABF0..=0xABF9 |
        0xFF10..=0xFF19 | 0x104A0..=0x104A9 | 0x10D30..=0x10D39 | 0x11066..=0x1106F |
        0x110F0..=0x110F9 | 0x11136..=0x1113F | 0x111D0..=0x111D9 | 0x112F0..=0x112F9 |
        0x11450..=0x11459 | 0x114D0..=0x114D9 | 0x11650..=0x11659 | 0x116C0..=0x116C9 |
        0x11730..=0x11739 | 0x118E0..=0x118E9 | 0x11950..=0x11959 | 0x11C50..=0x11C59 |
        0x11D50..=0x11D59 | 0x11DA0..=0x11DA9 | 0x11F50..=0x11F59 | 0x16A60..=0x16A69 |
        0x16AC0..=0x16AC9 | 0x16B50..=0x16B59 | 0x1D7CE..=0x1D7FF | 0x1E140..=0x1E149 |
        0x1E2F0..=0x1E2F9 | 0x1E4F0..=0x1E4F9 | 0x1E950..=0x1E959 | 0x1FBF0..=0x1FBF9)
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &byte in bytes {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xedb8_8320 & (0u32.wrapping_sub(crc & 1)));
        }
    }
    !crc
}

fn is_money(s: &str) -> bool {
    let s = s
        .strip_suffix("Dr")
        .or_else(|| s.strip_suffix("Cr"))
        .or_else(|| s.strip_suffix("DR"))
        .or_else(|| s.strip_suffix("CR"))
        .unwrap_or(s);
    let s = s
        .strip_prefix('(')
        .and_then(|v| v.strip_suffix(')'))
        .unwrap_or(s);
    let s = s.strip_prefix('-').unwrap_or(s);
    let Some((whole, fraction)) = s.split_once('.') else {
        return false;
    };
    fraction.chars().count() == 2
        && fraction.chars().all(is_python_decimal)
        && !whole.is_empty()
        && whole.chars().all(|ch| is_python_decimal(ch) || ch == ',')
        && whole.chars().any(is_python_decimal)
}

fn row_features(boxes: &[[i64; 4]], money: &[bool]) -> Vec<[i64; 2]> {
    let mut features = vec![[NOT_MONEY as i64, 0]; boxes.len()];
    let mut amounts: Vec<usize> = (0..boxes.len()).filter(|&i| money[i]).collect();
    amounts.sort_by_key(|&i| boxes[i][1] + boxes[i][3]);
    let center = |i: usize| (boxes[i][1] + boxes[i][3]) as f64 / 2.0;
    let mut rows: Vec<Vec<usize>> = Vec::new();
    for i in amounts {
        let cy = center(i);
        let height = (boxes[i][3] - boxes[i][1]).max(4) as f64;
        let matches = rows.last().is_some_and(|row| {
            let avg = row.iter().map(|&j| center(j)).sum::<f64>() / row.len() as f64;
            (cy - avg).abs() <= 0.6 * height
        });
        if matches {
            rows.last_mut().unwrap().push(i);
        } else {
            rows.push(vec![i]);
        }
    }
    for row in rows {
        let mut ranked = row.clone();
        ranked.sort_by_key(|&i| -boxes[i][2]);
        for (rank, i) in ranked.into_iter().enumerate() {
            features[i] = [rank.min(4) as i64, row.len().min(6) as i64];
        }
    }
    features
}

fn column_heads(boxes: &[[i64; 4]], hashes: &[i64], money: &[bool]) -> Vec<[i64; 3]> {
    let mut out = vec![[0; 3]; boxes.len()];
    for i in 0..boxes.len() {
        if !money[i] {
            continue;
        }
        let candidates: Vec<usize> = (0..boxes.len())
            .filter(|&j| {
                !money[j]
                    && boxes[j][2].min(boxes[i][2]) - boxes[j][0].max(boxes[i][0]) > 0
                    && boxes[j][3] <= boxes[i][1]
            })
            .collect();
        let Some(&mut_nearest) = candidates.first() else {
            continue;
        };
        let nearest = candidates.iter().skip(1).fold(mut_nearest, |best, &j| {
            if boxes[j][3] > boxes[best][3] {
                j
            } else {
                best
            }
        });
        let h = (boxes[nearest][3] - boxes[nearest][1]).max(4) as f64;
        let target = (boxes[nearest][1] + boxes[nearest][3]) as f64 / 2.0;
        let mut line: Vec<usize> = candidates
            .into_iter()
            .filter(|&j| ((boxes[j][1] + boxes[j][3]) as f64 / 2.0 - target).abs() <= 0.6 * h)
            .collect();
        line.sort_by_key(|&j| boxes[j][0]);
        for (slot, j) in line.into_iter().take(3).enumerate() {
            out[i][slot] = hashes[j];
        }
    }
    out
}

pub(crate) fn calibrate<const N: usize>(
    logits: &[[f32; N]],
    temperature: f64,
    qhat: f64,
) -> PyResult<Vec<(usize, Vec<usize>)>> {
    if !temperature.is_finite()
        || temperature <= 0.0
        || !(qhat == f64::INFINITY || (qhat.is_finite() && (0.0..=1.0).contains(&qhat)))
    {
        return Err(PyValueError::new_err("invalid RoleNet calibration"));
    }
    logits
        .iter()
        .map(|row| {
            if row.iter().any(|x| !x.is_finite()) {
                return Err(PyValueError::new_err("invalid RoleNet logits"));
            }
            let scaled: Vec<f64> = row.iter().map(|&x| f64::from(x) / temperature).collect();
            let max = scaled.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            if !max.is_finite() {
                return Err(PyValueError::new_err("invalid RoleNet calibration result"));
            }
            let exp: Vec<f64> = scaled.iter().map(|&x| (x - max).exp()).collect();
            let sum: f64 = exp.iter().sum();
            if !sum.is_finite() || sum <= 0.0 {
                return Err(PyValueError::new_err("invalid RoleNet calibration result"));
            }
            let probs: Vec<f64> = exp.iter().map(|x| x / sum).collect();
            let mut best = 0;
            for i in 1..N {
                if probs[i] > probs[best] {
                    best = i;
                }
            }
            let set = probs
                .iter()
                .enumerate()
                .filter_map(|(i, &p)| (1.0 - p <= qhat).then_some(i))
                .collect();
            Ok((best, set))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_hashes_and_money_detection_are_stable() {
        assert_eq!(crc32(b"123456789"), 0xcbf4_3926);
        assert_eq!(hash_word("Balance"), hash_word("BALANCE"));
        assert_ne!(hash_shape("ABC111"), 0);
        assert_eq!(hash_shape("Ⅷ"), 432);
        assert_eq!(hash_shape("²"), 45);
        assert!(is_money("١٢٣.٤٥"));
        assert!(is_money("(1,234.50)Cr"));
        assert!(!is_money("account-123"));
    }

    #[test]
    fn calibration_matches_argmax_and_conformal_threshold() {
        let logits = [[4.0, 0.0, -1.0], [0.0, 0.0, 0.0]];
        let output = calibrate(&logits, 1.0, 0.7).unwrap();
        assert_eq!(output[0], (0, vec![0]));
        assert_eq!(output[1].0, 0);
        assert_eq!(output[1].1, vec![0, 1, 2]);
    }

    #[test]
    fn row_and_column_features_use_only_position_and_surface_amounts() {
        let boxes = [[0, 0, 50, 10], [5, 30, 50, 40], [60, 30, 80, 40]];
        let money = [false, true, true];
        assert_eq!(row_features(&boxes, &money), vec![[5, 0], [1, 2], [0, 2]]);
        assert_eq!(
            column_heads(&boxes, &[31, 41, 51], &money),
            vec![[0, 0, 0], [31, 0, 0], [0, 0, 0]]
        );
    }

    #[test]
    fn windows_enforce_pdf_page_and_word_limits() {
        let word = Word {
            text: "x".into(),
            page: 0,
            x0: 0.0,
            y0: 0.0,
            x1: 1.0,
            y1: 1.0,
            pw: 1.0,
            ph: 1.0,
        };
        assert!(windows(&vec![word.clone(); MAX_WORDS_PER_PAGE]).is_ok());
        assert!(windows(&vec![word; MAX_WORDS_PER_PAGE + 1]).is_err());
        let pages: Vec<_> = (0..=MAX_PAGES)
            .map(|page| Word {
                page,
                text: "x".into(),
                x0: 0.0,
                y0: 0.0,
                x1: 1.0,
                y1: 1.0,
                pw: 1.0,
                ph: 1.0,
            })
            .collect();
        assert!(windows(&pages).is_err());
    }
}
