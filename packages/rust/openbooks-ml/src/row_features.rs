pub fn calculate(boxes: &[[i32; 4]], money: &[bool]) -> Option<Vec<[i32; 2]>> {
    if boxes.len() != money.len() || boxes.iter().flatten().any(|x| !(0..=1000).contains(x)) {
        return None;
    }

    let mut features = vec![[5, 0]; boxes.len()];
    let center = |i: usize| (boxes[i][1] + boxes[i][3]) as f64 / 2.0;
    let mut amounts: Vec<_> = (0..boxes.len()).filter(|&i| money[i]).collect();
    amounts.sort_by_key(|&i| boxes[i][1] + boxes[i][3]);

    let mut rest = amounts.as_mut_slice();
    while let Some((&first, remaining)) = rest.split_first() {
        let mut count = 1;
        let mut center_sum = center(first);
        for &i in remaining {
            let height = (boxes[i][3] - boxes[i][1]).max(4) as f64;
            let next_center = center(i);
            if (next_center - center_sum / count as f64).abs() > 0.6 * height {
                break;
            }
            count += 1;
            center_sum += next_center;
        }

        let (row, remaining) = rest.split_at_mut(count);
        row.sort_by_key(|&i| -boxes[i][2]);
        for (rank, &i) in row.iter().enumerate() {
            features[i] = [rank.min(4) as i32, count.min(6) as i32];
        }
        rest = remaining;
    }
    Some(features)
}

#[cfg(test)]
mod tests {
    use super::calculate;

    #[test]
    fn ranks_amounts_by_row_and_right_to_left_with_caps() {
        let boxes = [
            [30, 20, 40, 24],
            [10, 20, 20, 24],
            [50, 50, 60, 54],
            [0, 20, 5, 24],
        ];
        assert_eq!(
            calculate(&boxes, &[true, true, true, false]),
            Some(vec![[0, 2], [1, 2], [0, 1], [5, 0]])
        );

        let boxes = [[0, 20, 1, 24]; 7];
        assert_eq!(
            calculate(&boxes, &[true; 7]),
            Some(vec![[0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [4, 6], [4, 6]])
        );
    }

    #[test]
    fn accepts_normalized_boundaries_and_empty_input() {
        assert_eq!(calculate(&[], &[]), Some(vec![]));
        assert_eq!(
            calculate(&[[0, 0, 1000, 1000]], &[true]),
            Some(vec![[0, 1]])
        );
    }

    #[test]
    fn rejects_mismatched_flags_and_out_of_range_coordinates() {
        assert_eq!(calculate(&[[0, 0, 1, 1]], &[]), None);
        assert_eq!(calculate(&[[0, 0, 1001, 1]], &[true]), None);
        assert_eq!(calculate(&[[-1, 0, 1, 1]], &[true]), None);
    }
}
