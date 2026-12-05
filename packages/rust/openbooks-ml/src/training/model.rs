use burn::{
    nn::{
        Embedding, EmbeddingConfig, LayerNorm, LayerNormConfig, Linear, LinearConfig,
        activation::ActivationConfig,
        transformer::{TransformerEncoder, TransformerEncoderConfig, TransformerEncoderInput},
    },
    prelude::*,
    tensor::{Bool, Int},
};

#[derive(Module, Debug)]
pub struct RoleNet {
    word: Embedding,
    shape: Embedding,
    xe: Embedding,
    ye: Embedding,
    we: Embedding,
    he: Embedding,
    pos: Embedding,
    rank: Embedding,
    nmon: Embedding,
    tf: TransformerEncoder,
    norm: LayerNorm,
    role: Linear,
    vtype: Linear,
    width: usize,
    max_len: usize,
}

pub struct Features {
    pub word: Tensor<2, Int>,
    pub shape: Tensor<2, Int>,
    pub x0: Tensor<2, Int>,
    pub y0: Tensor<2, Int>,
    pub x1: Tensor<2, Int>,
    pub y1: Tensor<2, Int>,
    pub width: Tensor<2, Int>,
    pub height: Tensor<2, Int>,
    pub rank: Tensor<2, Int>,
    pub nmon: Tensor<2, Int>,
    pub headers: Tensor<2, Int>,
    pub padding: Tensor<2, Bool>,
}

impl RoleNet {
    pub fn new(device: &Device, width: usize, layers: usize, heads: usize, max_len: usize) -> Self {
        let embedding = |count| EmbeddingConfig::new(count, width).init(device);
        Self {
            word: embedding(16_384),
            shape: embedding(512),
            xe: embedding(1_001),
            ye: embedding(1_001),
            we: embedding(1_001),
            he: embedding(1_001),
            pos: embedding(max_len),
            rank: embedding(6),
            nmon: embedding(7),
            tf: TransformerEncoderConfig::new(width, width * 4, heads, layers)
                .with_dropout(0.1)
                .with_norm_first(true)
                .with_activation(ActivationConfig::Gelu)
                .init(device),
            norm: LayerNormConfig::new(width).init(device),
            role: LinearConfig::new(width, 6).init(device),
            vtype: LinearConfig::new(width, 4).init(device),
            width,
            max_len,
        }
    }

    pub fn forward(&self, features: Features) -> Result<(Tensor<3>, Tensor<3>), String> {
        let [batch, tokens] = features.word.dims();
        if tokens == 0
            || tokens > self.max_len
            || [
                features.shape.dims(),
                features.x0.dims(),
                features.y0.dims(),
                features.x1.dims(),
                features.y1.dims(),
                features.width.dims(),
                features.height.dims(),
                features.rank.dims(),
                features.nmon.dims(),
                features.padding.dims(),
            ]
            .iter()
            .any(|dims| *dims != [batch, tokens])
        {
            return Err("RoleNet feature tensors have inconsistent shapes".into());
        }
        if features.headers.dims() != [batch, tokens * 3] {
            return Err(
                "RoleNet header tensor must contain three token IDs per input token".into(),
            );
        }
        let pos = Tensor::<1, Int>::arange(0..tokens as i64, &features.word.device())
            .reshape([1, tokens])
            .expand([batch, tokens]);
        let header_ids = features.headers.reshape([batch, tokens * 3]);
        let header_mask =
            header_ids
                .clone()
                .not_equal_elem(0)
                .float()
                .reshape([batch, tokens * 3, 1]);
        let headers = (self.word.forward(header_ids) * header_mask)
            .reshape([batch, tokens, 3, self.width])
            .sum_dim(2)
            .reshape([batch, tokens, self.width]);
        let word_mask = features
            .word
            .clone()
            .not_equal_elem(0)
            .float()
            .reshape([batch, tokens, 1]);
        let shape_mask = features
            .shape
            .clone()
            .not_equal_elem(0)
            .float()
            .reshape([batch, tokens, 1]);
        let embedded = (self.word.forward(features.word) * word_mask)
            + (self.shape.forward(features.shape) * shape_mask)
            + self.xe.forward(features.x0)
            + self.xe.forward(features.x1)
            + self.ye.forward(features.y0)
            + self.ye.forward(features.y1)
            + self.we.forward(features.width)
            + self.he.forward(features.height)
            + self.pos.forward(pos)
            + self.rank.forward(features.rank)
            + self.nmon.forward(features.nmon)
            + headers;
        let hidden = self.norm.forward(
            self.tf
                .forward(TransformerEncoderInput::new(embedded).mask_pad(features.padding)),
        );
        Ok((
            self.role.forward(hidden.clone()),
            self.vtype.forward(hidden),
        ))
    }
}
