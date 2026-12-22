//! Dex Panels layout document, commands and view projection.
mod command;
mod copies;
use copies::Rules;
mod edit;
mod geometry;
mod model;
mod validate;
pub use geometry::*;
pub use model::*;
mod store;
pub use store::*;
