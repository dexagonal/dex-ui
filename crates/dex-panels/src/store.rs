use crate::*;

/// One reversible edit or history operation. Focus changes do not create an undo step.
#[derive(Clone, Debug)]
pub enum Edit {
    Run(Command),
    Undo,
    Redo,
}
impl From<Command> for Edit {
    fn from(value: Command) -> Self {
        Self::Run(value)
    }
}

/// Single writer, with a revision guard for drags and asynchronous window creation.
pub struct PanelStore {
    state: Layout,
    policies: Catalog,
    revision: u64,
    undo: Vec<Layout>,
    redo: Vec<Layout>,
    limit: usize,
}

impl PanelStore {
    pub fn new(state: Layout, policies: Catalog) -> Result<Self> {
        state.validate_import(&policies)?;
        Ok(Self {
            state,
            policies,
            revision: 0,
            undo: vec![],
            redo: vec![],
            limit: 32,
        })
    }

    pub fn with_history_limit(mut self, count: usize) -> Self {
        self.limit = count;
        for entries in [&mut self.undo, &mut self.redo] {
            entries.drain(..entries.len().saturating_sub(count));
        }
        self
    }
    pub fn layout(&self) -> &Layout {
        &self.state
    }
    pub fn catalog(&self) -> &Catalog {
        &self.policies
    }
    pub fn policy(&self, id: &str) -> Option<&Policy> {
        self.policies.get(self.state.source(id))
    }
    pub fn revision(&self) -> u64 {
        self.revision
    }
    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }
    pub fn can_redo(&self) -> bool {
        !self.redo.is_empty()
    }

    pub fn configure(&mut self, rules: Catalog) -> Result<()> {
        self.state.validate(&rules)?;
        self.policies = rules;
        self.undo.clear();
        self.redo.clear();
        self.revision += 1;
        Ok(())
    }

    pub fn preview(&self, edit: &Edit, revision: u64) -> Result<Layout> {
        if self.revision != revision {
            return Err(Error::Stale);
        }
        match edit {
            Edit::Undo => self.undo.last().cloned().ok_or(Error::Target),
            Edit::Redo => self.redo.last().cloned().ok_or(Error::Target),
            Edit::Run(command) => self.state.apply(command, &self.policies),
        }
    }

    pub fn dispatch(&mut self, edit: &Edit, revision: u64) -> Result<()> {
        let next = self.preview(edit, revision)?;
        let old = std::mem::replace(&mut self.state, next);
        match edit {
            Edit::Run(Command::Focus { .. }) => {}
            Edit::Run(Command::Recover { .. }) => {
                self.undo.clear();
                self.redo.clear();
            }
            Edit::Run(_) => {
                self.undo.push(old);
                if self.undo.len() > self.limit {
                    self.undo.remove(0);
                }
                self.redo.clear();
            }
            Edit::Undo => {
                self.undo.pop();
                self.redo.push(old);
            }
            Edit::Redo => {
                self.redo.pop();
                self.undo.push(old);
            }
        }
        self.revision += 1;
        Ok(())
    }
}
