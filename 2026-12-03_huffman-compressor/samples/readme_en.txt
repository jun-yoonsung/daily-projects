Huffman coding assigns short bit strings to frequent symbols and long bit strings to rare ones.
The algorithm repeatedly merges the two least frequent nodes into a new node whose weight is their sum,
until only the root remains. Reading the path from the root to each leaf gives that symbol's code:
a left branch adds a zero and a right branch adds a one. Because no code is a prefix of another,
the decoder can read the bit stream from left to right without any separators.

A canonical Huffman code keeps only the code length of each symbol. Codes of the same length are
consecutive integers, and symbols are ordered first by length and then by value. The decoder can
rebuild the exact same codes from the lengths alone, so the file header stays small.

Huffman coding is optimal among prefix codes that encode one symbol at a time, but it can never
beat the entropy of the byte distribution. Data with long repeated patterns compresses far better
with dictionary methods such as LZ77, which is why deflate combines both techniques.
