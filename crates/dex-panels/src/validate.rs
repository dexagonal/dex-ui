use crate::*;
use std::collections::{BTreeMap, BTreeSet};

pub(crate) fn valid_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 96
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".:_-".contains(&c))
}

impl Rect {
    pub fn normalized(&self) -> bool {
        self.x >= 0.
            && self.y >= 0.
            && self.w > 0.
            && self.h > 0.
            && self.x + self.w <= 1.0000001
            && self.y + self.h <= 1.0000001
    }
}

fn visit<'a>(
    node: &'a Node,
    depth: usize,
    links: &mut BTreeMap<&'a str, (Axis, f64)>,
) -> Result<()> {
    if depth > 32 {
        return Err(Error::Invalid);
    }
    match node {
        Node::Stack { tabs, active } => {
            if tabs.is_empty() || !tabs.contains(active) {
                return Err(Error::Invalid);
            }
        }
        Node::Split {
            axis,
            ratio,
            first,
            second,
            link,
            collapsed,
        } => {
            if let Some(side) = collapsed {
                let group = if *side == Side::First { first } else { second };
                if !matches!(**group, Node::Stack { .. }) {
                    return Err(Error::Invalid);
                }
            }
            if !(*ratio > 0. && *ratio < 1.) {
                return Err(Error::Invalid);
            }
            if let Some(key) = link {
                let value = (*axis, *ratio);
                if !valid_id(key) || links.insert(key, value).is_some_and(|old| old != value) {
                    return Err(Error::Invalid);
                }
            }
            visit(first, depth + 1, links)?;
            visit(second, depth + 1, links)?;
        }
    }
    Ok(())
}

impl Layout {
    pub fn validate(&self, catalog: &Catalog) -> Result<()> {
        if self.version != 1 {
            return Err(Error::Version);
        }
        if self.windows.first().is_none_or(|w| w.id != MAIN)
            || catalog.is_empty()
            || catalog.len() + self.copies.len() > 512
        {
            return Err(Error::Invalid);
        }
        for (id, copy) in &self.copies {
            if !valid_id(id) || catalog.contains_key(id) {
                return Err(Error::Invalid);
            }
            if !catalog.contains_key(&copy.source) {
                return Err(Error::UnknownPanel);
            }
        }
        let mut ids = BTreeSet::new();
        let mut windows = BTreeSet::new();
        for w in &self.windows {
            if !valid_id(&w.id) || w.id != MAIN && w.root.is_none() && w.floats.is_empty() {
                return Err(Error::Invalid);
            }
            if !windows.insert(&w.id) {
                return Err(Error::Duplicate);
            }
            if let Some(n) = &w.root {
                visit(n, 0, &mut BTreeMap::new())?;
            }
            for f in &w.floats {
                if !f.frame.normalized() {
                    return Err(Error::Invalid);
                }
            }
            for id in w.panels() {
                let policy = catalog.get(self.source(id)).ok_or(Error::UnknownPanel)?;
                if !valid_id(id)
                    || ![policy.min_width, policy.min_height]
                        .iter()
                        .all(|v| (1.0..=100_000.).contains(v))
                {
                    return Err(Error::Invalid);
                }
                if !ids.insert(id) {
                    return Err(Error::Duplicate);
                }
            }
        }
        if ids.len() != catalog.len() + self.copies.len() {
            return Err(Error::Missing);
        }
        let w = self.owner(&self.focus)?;
        if !w.floats.iter().any(|f| f.id == self.focus)
            && !w.root.as_ref().is_some_and(|n| n.active(&self.focus))
        {
            return Err(Error::Invalid);
        }
        Ok(())
    }
}
