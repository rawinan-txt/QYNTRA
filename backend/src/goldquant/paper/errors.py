class PaperError(Exception):
    """Paper-trading API error; `code` is an API error code."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message
